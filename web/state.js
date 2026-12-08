// Presentation only. Songs and business rules remain in Rust.
export const state = {
  library: { songs: [], setlists: [] },
  tab: 'library',
  query: '',
  reader: null,
  readerRequest: 0,
  busy: false,
  cloudStatus: {configured:false,url:'',workspaceId:'',writeEnabled:false,pending:0,conflicts:[],versions:{}},
  syncing: false,
  editingCloudVersion: null,
  fontSize: Math.min(34, Math.max(16, Number(localStorage.getItem('ensayo-font')) || 22)),
  dark: localStorage.getItem('ensayo-dark') === 'true',
  showChords: true,
  editingSetlist: null,
  dialog: null,
  pendingAction: null,
  submitting: null,
};
