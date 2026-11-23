// Quien ve el dashboard v2 lo tiene como "el" dashboard: el botón Dashboard y los
// redirects (index, rutas desconocidas, RequireRole) llevan ahí. El legacy queda
// escondido: sólo se llega estando en el v2, tocando el mismo botón Dashboard.
// Quien no ve el v2 sigue con el legacy, que es el único que tiene.
export const LEGACY_DASHBOARD_PATH = '/dashboard'
export const DASHBOARD_V2_PATH = '/dashboard-v2'

export const dashboardHome = canSeeV2 => (canSeeV2 ? DASHBOARD_V2_PATH : LEGACY_DASHBOARD_PATH)

// Destino, resaltado y tooltip del botón Dashboard según la pantalla actual.
export function dashboardNavLink(pathname, canSeeV2) {
  const path = pathname.replace(/\/+$/, '')
  const onV2 = canSeeV2 && path === DASHBOARD_V2_PATH
  return {
    to: canSeeV2 && !onV2 ? DASHBOARD_V2_PATH : LEGACY_DASHBOARD_PATH,
    active: onV2 || path === LEGACY_DASHBOARD_PATH,
    title: onV2 ? 'Ir al dashboard anterior' : undefined
  }
}
