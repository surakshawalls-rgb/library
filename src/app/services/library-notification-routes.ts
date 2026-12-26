// Include legacy destinations used by the shared database triggers.
export const libraryRoutes = [
  '/library', '/library-grid', '/library-dashboard', '/library-expenses',
  '/library-students', '/library-seats', '/library-attendance', '/library-complaints',
  '/library-registration-requests', '/library-bulk-whatsapp', '/library/resources', '/resources'
];

export function libraryDestination(route: string): string {
  if (route === '/library-seats' || route === '/library-attendance') return '/library-grid';
  return libraryRoutes.includes(route) ? route : '/library';
}
