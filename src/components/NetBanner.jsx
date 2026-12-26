import { closeUnsaved, tryNow, useNet } from '../lib/net'
import '../styles/net-banner.css'

const TEXT = {
  read: 'Internet is slow. Still loading...',
  retry: 'No internet, or it is very slow. Trying again...',
  save: 'Internet is slow. Still saving, please wait. Don’t press Save again.',
}

export default function NetBanner() {
  const { show, unsaved } = useNet()
  if (!show && !unsaved) return null
  return (
    <div className="net-banners" role="status">
      {unsaved && (
        <p className="net-banner bad">
          <span><b>{unsaved}</b> Check the internet, then look if it is there before you save again.</span>
          <button type="button" onClick={closeUnsaved}>OK</button>
        </p>
      )}
      {show && (
        <p className="net-banner">
          <span>{TEXT[show]}</span>
          {show === 'retry' && <button type="button" onClick={tryNow}>Try now</button>}
        </p>
      )}
    </div>
  )
}
