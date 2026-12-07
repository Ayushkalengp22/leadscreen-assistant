/** MV3 manifest. Dev builds also run on the local mock page (http://localhost:5555). */
export function buildManifest(dev: boolean) {
  const matches = ['https://*.indiamart.com/*', ...(dev ? ['http://localhost:5555/*'] : [])];
  return {
    manifest_version: 3,
    name: dev ? 'BuyLead Assistant (dev)' : 'BuyLead Assistant',
    version: '0.1.0',
    description: 'Screens visible IndiaMART BuyLeads against your rules and assists with Contact Buyer Now.',
    permissions: ['storage', 'sidePanel'],
    host_permissions: matches,
    background: { service_worker: 'background.js', type: 'module' },
    side_panel: { default_path: 'sidepanel.html' },
    action: { default_title: 'Open BuyLead Assistant' },
    content_scripts: [{ matches, js: ['content.js'], run_at: 'document_idle' }],
  };
}
