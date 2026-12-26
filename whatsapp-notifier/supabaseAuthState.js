// supabaseAuthState.js
// Drop-in replacement for Baileys' useMultiFileAuthState, but persists the
// WhatsApp session to a Supabase table instead of the local filesystem.
//
// Why: on free hosting (e.g. Render free tier), the local disk is wiped
// every time the service restarts after spinning down from inactivity.
// Storing the session in Supabase means it survives restarts/redeploys.
//
// Requires a table (see sql/whatsapp_auth.sql):
//   create table whatsapp_auth (key text primary key, value jsonb, updated_at timestamptz default now());
//
// IMPORTANT — why this keeps an in-memory copy and writes in order:
// The encryption ("signal") keys change with EVERY message. The old version
// wrote them to Supabase in parallel, unordered, and never checked for
// errors, while reads always went back to the database. So a read could get
// an older key than the one just written, or a failed write was silently
// lost. Then the encryption state on our side no longer matched the
// patient's phone, and the patient saw "Waiting for this message. This may
// take a while." instead of the text. Now:
//   - every read/write goes through an in-memory cache (always the latest),
//   - database writes happen one after another in the exact order they were
//     made, retried if Supabase hiccups, and
//   - flush() lets the server finish saving before it shuts down.

const { proto, initAuthCreds, BufferJSON } = require('@whiskeysockets/baileys')

const MISSING = Symbol('missing')

// Every Supabase call gets a time limit. Without one, a single request that
// hangs while Supabase is down never finishes; every later write waits behind
// it in the queue, and the WhatsApp service (which waits for the queue before
// reconnecting) stays stuck on "Generating QR code..." until it is restarted.
const DB_TIMEOUT_MS = 10000
const limited = (query) => query.abortSignal(AbortSignal.timeout(DB_TIMEOUT_MS))

async function useSupabaseAuthState(supabase) {
  const cache = new Map() // key -> value | MISSING
  let writeChain = Promise.resolve()

  async function readFromDb(key) {
    const { data, error } = await limited(supabase
      .from('whatsapp_auth')
      .select('value')
      .eq('key', key))
      .maybeSingle()
    if (error) throw new Error(`Supabase read failed for ${key}: ${error.message}`)
    if (!data) return null
    return JSON.parse(JSON.stringify(data.value), BufferJSON.reviver)
  }

  async function readData(key) {
    if (cache.has(key)) {
      const v = cache.get(key)
      return v === MISSING ? null : v
    }
    let value = null
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        value = await readFromDb(key)
        break
      } catch (err) {
        console.error(err.message, `(attempt ${attempt}/3)`)
        if (attempt === 3) return null // don't cache a failed read
        await new Promise((r) => setTimeout(r, 400 * attempt))
      }
    }
    // A write may have landed in the cache while we were reading; keep that.
    if (!cache.has(key)) cache.set(key, value == null ? MISSING : value)
    const v = cache.get(key)
    return v === MISSING ? null : v
  }

  // Set by clearAll(): this session is being thrown away, so queued and new
  // writes are dropped instead of being saved (or saved back after the clear).
  let closed = false

  // Queue a DB write behind all earlier ones so they reach Supabase in order.
  function enqueue(label, fn) {
    if (closed) return writeChain
    writeChain = writeChain.then(async () => {
      for (let attempt = 1; attempt <= 4; attempt++) {
        if (closed) return
        let error
        try {
          ({ error } = await limited(fn()))
        } catch (err) {
          error = err
        }
        if (!error) return
        console.error(`Supabase write failed for ${label}: ${error.message} (attempt ${attempt}/4)`)
        if (attempt < 4) await new Promise((r) => setTimeout(r, 500 * attempt))
      }
    }).catch((err) => console.error(`Supabase write crashed for ${label}:`, err?.message || err))
    return writeChain
  }

  const toRow = (key, value) => ({
    key,
    value: JSON.parse(JSON.stringify(value, BufferJSON.replacer)),
    updated_at: new Date().toISOString(),
  })

  function writeData(key, value) {
    if (closed) return writeChain
    cache.set(key, value)
    const row = toRow(key, value)
    return enqueue(key, () => supabase.from('whatsapp_auth').upsert(row))
  }

  // Many keys at once (Baileys sets hundreds right after linking a phone):
  // one upsert and one delete per batch instead of one request per key, so
  // the queue doesn't fall minutes behind and Supabase isn't flooded.
  const BATCH = 200
  function writeMany(rows, removed) {
    for (let i = 0; i < rows.length; i += BATCH) {
      const part = rows.slice(i, i + BATCH)
      enqueue(`${part.length} keys`, () => supabase.from('whatsapp_auth').upsert(part))
    }
    for (let i = 0; i < removed.length; i += BATCH) {
      const part = removed.slice(i, i + BATCH)
      enqueue(`delete ${part.length} keys`, () => supabase.from('whatsapp_auth').delete().in('key', part))
    }
  }

  const creds = (await readData('creds')) || initAuthCreds()
  // readData() also returns null when the database can't be read. Starting with
  // empty creds then would overwrite the linked session, so stop and retry later.
  if (!cache.has('creds')) throw new Error('Could not read the saved WhatsApp session from the database')

  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const data = {}
          await Promise.all(
            ids.map(async (id) => {
              let value = await readData(`${type}-${id}`)
              if (type === 'app-state-sync-key' && value) {
                value = proto.Message.AppStateSyncKeyData.fromObject(value)
              }
              data[id] = value
            })
          )
          return data
        },
        set: async (data) => {
          if (closed) return
          const rows = []
          const removed = []
          for (const category in data) {
            for (const id in data[category]) {
              const value = data[category][id]
              const key = `${category}-${id}`
              if (value) {
                cache.set(key, value)
                rows.push(toRow(key, value))
              } else {
                cache.set(key, MISSING)
                removed.push(key)
              }
            }
          }
          writeMany(rows, removed)
          // Cache is already updated synchronously above; the DB catches up in order.
        },
      },
    },
    saveCreds: () => writeData('creds', creds),

    // Copies of messages we sent, so WhatsApp can ask us to re-send one when
    // the patient's phone couldn't decrypt it the first time.
    saveSentMessage: (id, message) => {
      if (!id || !message) return
      writeData(`msg-${id}`, proto.Message.toObject(message, { bytes: Buffer, longs: Number, defaults: false }))
    },
    loadSentMessage: async (id) => {
      const obj = await readData(`msg-${id}`)
      return obj ? proto.Message.fromObject(obj) : undefined
    },
    pruneSentMessages: async (olderThanDays = 14) => {
      const cutoff = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000).toISOString()
      const { error } = await limited(supabase.from('whatsapp_auth').delete().like('key', 'msg-%').lt('updated_at', cutoff))
      if (error) console.error('Could not prune old stored messages:', error.message)
    },

    // Wait until every queued write has reached Supabase (used on shutdown).
    flush: () => writeChain,

    // Don't wait for a long queue of writes for a session we are deleting:
    // drop them, let the one in flight finish (bounded by its time limit), then clear.
    clearAll: async () => {
      closed = true
      cache.clear()
      await Promise.race([writeChain, new Promise((r) => setTimeout(r, DB_TIMEOUT_MS + 2000))])
      // Keep the saved WhatsApp Web version, the appointment alerts
      // (push.js) and the backup status (backup.js); delete only the session.
      const { error } = await limited(supabase.from('whatsapp_auth').delete().neq('key', 'wa-web-version').not('key', 'like', 'push-%').not('key', 'like', 'backup-%'))
      if (error) throw new Error(`Could not clear the saved WhatsApp session: ${error.message}`)
    },
  }
}

module.exports = { useSupabaseAuthState }
