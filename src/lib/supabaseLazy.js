// Same `supabase.from(...)...then(...)` API as src/lib/supabase.js, but the
// Supabase library (~210 KB) is only downloaded when a query actually runs.
// Used by components on the home page (blog/gallery/testimonials previews,
// popup) so the first paint on slow mobile networks doesn't wait for it.
//
// The query is recorded (e.g. .select().eq().order()) and replayed on the
// real client once it has loaded. Only for read queries awaited with
// .then()/await — use src/lib/supabase.js directly for anything else.
function lazyQuery(table) {
  const calls = []
  const proxy = new Proxy({}, {
    get(_, prop) {
      if (prop === 'then') {
        return (resolve, reject) =>
          import('./supabase')
            .then(({ supabase }) => {
              let q = supabase.from(table)
              for (const [name, args] of calls) q = q[name](...args)
              return q
            })
            .then(resolve, reject)
      }
      return (...args) => { calls.push([prop, args]); return proxy }
    },
  })
  return proxy
}

export const supabase = { from: lazyQuery }
