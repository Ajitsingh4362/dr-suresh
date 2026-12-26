import { useEffect, useState } from 'react'
import {
  alertStatus, alertVolume, daySummaryOn, isIos, playTune, sendSummaryNow, sendTestAlert, setAlertVolume, setDaySummary,
  turnAlertsOff, turnAlertsOn,
} from '../../lib/alerts'

const STATUS = {
  on: ['Alerts are on', 'This device gets a notification for every new appointment, also when the admin panel is closed.'],
  off: ['Alerts are off', 'Turn them on to get a notification for every new appointment, also when the admin panel is closed.'],
  blocked: ['Notifications are blocked', 'Open this device’s settings for the browser or the installed app, allow notifications, then open this page again.'],
  install: ['Install the app first', 'On iPhone, notifications work only in the installed app. In Safari tap Share, then “Add to Home Screen”. Open the new icon and come back to this page.'],
  unsupported: ['Not possible in this browser', 'Open the admin panel in Chrome (Android, computer) or Safari (iPhone).'],
}

export default function AdminAlerts() {
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState(null) // { text, bad }
  const [volume, setVolume] = useState(alertVolume)
  const [summary, setSummary] = useState(daySummaryOn)

  useEffect(() => {
    const check = () => { if (document.visibilityState === 'visible') alertStatus().then(setStatus) }
    check()
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])

  async function run(what, action, done) {
    setBusy(what)
    setNote(null)
    try {
      await action()
      if (done) setNote({ text: done })
    } catch (err) {
      setNote({ text: err.message || 'That did not work. Please try again.', bad: true })
    }
    setStatus(await alertStatus())
    setBusy('')
  }

  function changeVolume(v) {
    setVolume(v)
    setAlertVolume(v)
  }

  if (!status) return <div className="admin-panel"><p className="admin-empty">Loading...</p></div>
  const [title, text] = STATUS[status]

  return (
    <div className="admin-panel alerts-page">
      <div className="admin-panel-header"><h1>Appointment Alerts</h1></div>

      <section className="alerts-card">
        <h2><i className={`alerts-dot${status === 'on' ? ' on' : ''}`} />{title}</h2>
        <p>{text}</p>
        {status === 'off' && (
          <button type="button" className="admin-btn-primary" disabled={Boolean(busy)} onClick={() => run('on', turnAlertsOn)}>
            {busy === 'on' ? 'Turning on... (up to 1 minute)' : 'Turn on alerts'}
          </button>
        )}
        {status === 'on' && (
          <div className="alerts-buttons">
            <button type="button" className="admin-btn-primary" disabled={Boolean(busy)}
              onClick={() => run('test', sendTestAlert, 'Sent. It arrives in about 5 seconds. Lock the phone now to see it on the lock screen.')}>
              {busy === 'test' ? 'Sending...' : 'Send a test alert'}
            </button>
            <button type="button" className="admin-btn-outline" disabled={Boolean(busy)} onClick={() => run('off', turnAlertsOff)}>Turn off</button>
          </div>
        )}
        {note && <p role="status" className={note.bad ? 'alerts-note bad' : 'alerts-note'}>{note.text}</p>}
      </section>

      {status === 'on' && (
        <section className="alerts-card">
          <h2><i className={`alerts-dot${summary ? ' on' : ''}`} />Day summary at 9 PM</h2>
          <p>Every night: today’s appointments, new patients, money received and due, and tomorrow’s appointments.</p>
          <div className="alerts-buttons">
            {summary && <button type="button" className="admin-btn-primary" disabled={Boolean(busy)} onClick={() => run('summary', sendSummaryNow, 'Sent. It arrives in a few seconds.')}>{busy === 'summary' ? 'Sending...' : 'See today’s now'}</button>}
            <button type="button" className="admin-btn-outline" disabled={Boolean(busy)} onClick={() => run('switch', () => setDaySummary(!summary).then(() => setSummary(!summary)))}>{summary ? 'Turn off' : 'Turn on'}</button>
          </div>
        </section>
      )}

      <section className="alerts-card">
        <h2>Clinic tune</h2>
        <p>Plays when an appointment comes while the admin panel is open.</p>
        <label className="alerts-volume">
          <span>Volume <b>{volume}%</b></span>
          <input type="range" min="0" max="200" step="10" value={volume} onChange={(e) => changeVolume(Number(e.target.value))} />
        </label>
        <button type="button" className="admin-btn-outline" disabled={!volume} onClick={() => playTune(volume)}>Play the tune</button>
        <p className="alerts-small">200% is the loudest. The phone’s own media volume also counts, so keep it up.</p>
      </section>

      <section className="alerts-card">
        <h2>Sound when the app is closed</h2>
        <p>The phone then plays its own notification sound, at its own notification volume. A website cannot choose that sound.</p>
        {!isIos() && (
          <>
            <p>Many Android phones let you pick the clinic tune yourself:</p>
            <ol>
              <li>Download the tune with the button below.</li>
              <li>Hold down one of these notifications and open its settings.</li>
              <li>Tap Sound and choose the downloaded file.</li>
            </ol>
            <a className="admin-btn-outline" href="/sounds/usha-alert.wav" download="Usha-Alert.wav">Download the tune</a>
          </>
        )}
      </section>
    </div>
  )
}
