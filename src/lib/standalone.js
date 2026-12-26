// Opened as an installed app (home screen icon), not in a browser tab
export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true
