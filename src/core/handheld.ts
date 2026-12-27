/** Phones and tablets, iPads that call themselves a Mac included: the same test as first() in core/governor.ts and the page's early fetch (vite.config.ts). */
export const handheld = typeof navigator !== 'undefined' && (/Mobi|Android|iPhone|iPad/.test(navigator.userAgent) || navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform ?? ''));
/** A phone or tablet that starts in the car (Mirai's start: cars/index.ts) needs no scooter before the landing. Its rider, its pictures and the shared scooters parked about the city then come after the car (main.ts, vite.config.ts), and the switch to the scooter waits for them (core/ride.ts). */
export const riderLater = (params: URLSearchParams) => handheld && params.get('vehicle') !== 'scooter';
