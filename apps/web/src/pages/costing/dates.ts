/** Business dates in Asia/Dhaka for the costing filters. */
export const todayDhaka = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
export const monthStart = () => `${todayDhaka().slice(0, 8)}01`;
