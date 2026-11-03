import { useEffect, useState } from 'react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import Badge from '../components/Badge';

export default function Security() {
  const { user } = useAuth();
  const [keys, setKeys] = useState([]);
  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [revealedKey, setRevealedKey] = useState(null);
  const [users, setUsers] = useState([]);
  const [audit, setAudit] = useState([]);
  const [maskInput, setMaskInput] = useState('Contact me at jane@company.com or 9876543210, key sk-abcdef1234567890');
  const [maskOutput, setMaskOutput] = useState('');

  const isAdmin = user?.role === 'admin';

  async function load() {
    const k = await api.get('/security/keys');
    setKeys(k.data);
    if (isAdmin) {
      const [u, a] = await Promise.all([api.get('/security/users'), api.get('/security/audit')]);
      setUsers(u.data);
      setAudit(a.data.data);
    }
  }

  useEffect(() => { if (user) load(); }, [user]);

  async function createKey(e) {
    e.preventDefault();
    if (!newKeyLabel) return;
    const { data } = await api.post('/security/keys', { label: newKeyLabel });
    setRevealedKey(data.rawKey);
    setNewKeyLabel('');
    load();
  }

  async function revokeKey(id) {
    await api.patch(`/security/keys/${id}/revoke`);
    load();
  }

  async function changeRole(id, role) {
    await api.patch(`/security/users/${id}/role`, { role });
    load();
  }

  function testMask() {
    // Mirrors backend MaskShield regex so the demo works without a round trip.
    let masked = maskInput;
    masked = masked.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[MASKED_EMAIL]');
    masked = masked.replace(/\b\d{10}\b/g, '[MASKED_PHONE]');
    masked = masked.replace(/\b(sk|pk|key)-[a-zA-Z0-9]{16,}\b/g, '[MASKED_API_KEY]');
    setMaskOutput(masked);
  }

  if (!user) {
    return <div className="card p-6 text-sm text-muted">Sign in to manage security settings.</div>;
  }

  return (
    <div className="space-y-6">
      <h1 className="font-display text-xl font-semibold">Security</h1>

      <div className="card p-4">
        <h2 className="font-display text-sm font-semibold mb-3">MaskShield — try it</h2>
        <textarea value={maskInput} onChange={(e) => setMaskInput(e.target.value)} rows={2} className="w-full bg-base border border-border rounded-lg text-xs px-3 py-2 mb-2" />
        <button onClick={testMask} className="bg-surface2 text-xs font-medium px-3 py-2 rounded-lg mb-2">Mask this text</button>
        {maskOutput && <pre className="bg-base rounded-lg p-3 text-xs whitespace-pre-wrap">{maskOutput}</pre>}
      </div>

      <div className="card p-4">
        <h2 className="font-display text-sm font-semibold mb-3">KeyVault</h2>
        {isAdmin && (
          <form onSubmit={createKey} className="flex gap-2 mb-4">
            <input placeholder="Key label (e.g. production-server)" value={newKeyLabel} onChange={(e) => setNewKeyLabel(e.target.value)} className="flex-1 bg-base border border-border rounded-lg text-sm px-3 py-2" />
            <button className="bg-pulse/10 text-pulse text-sm font-medium px-4 py-2 rounded-lg">Generate key</button>
          </form>
        )}
        {revealedKey && (
          <div className="bg-warn/10 text-warn text-xs rounded-lg p-3 mb-3 font-mono break-all">
            Copy this now — it won't be shown again: {revealedKey}
          </div>
        )}
        <div className="space-y-2">
          {keys.map((k) => (
            <div key={k._id} className="flex items-center justify-between text-xs bg-base rounded-lg p-3">
              <div>
                <div className="font-medium">{k.label}</div>
                <div className="font-mono text-muted">{k.keyPreview}</div>
              </div>
              {k.revoked ? <Badge tone="failed">revoked</Badge> : isAdmin && (
                <button onClick={() => revokeKey(k._id)} className="text-crit font-medium">Revoke</button>
              )}
            </div>
          ))}
          {keys.length === 0 && <div className="text-xs text-muted">No API keys yet.</div>}
        </div>
      </div>

      {isAdmin && (
        <>
          <div className="card p-4">
            <h2 className="font-display text-sm font-semibold mb-3">AccessTier — users &amp; roles</h2>
            <div className="space-y-2">
              {users.map((u) => (
                <div key={u._id} className="flex items-center justify-between text-xs bg-base rounded-lg p-3">
                  <div>
                    <div className="font-medium">{u.name}</div>
                    <div className="text-muted">{u.email}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={u.role}>{u.role}</Badge>
                    <select
                      value={u.role}
                      onChange={(e) => changeRole(u._id, e.target.value)}
                      className="bg-surface border border-border rounded text-xs px-2 py-1"
                    >
                      <option value="user">user</option>
                      <option value="admin">admin</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card p-4">
            <h2 className="font-display text-sm font-semibold mb-3">AuditTrail</h2>
            <div className="space-y-1.5 max-h-72 overflow-y-auto">
              {audit.map((a) => (
                <div key={a._id} className="flex justify-between text-xs bg-base rounded-lg p-2.5">
                  <span>{a.action} <span className="text-muted">by {a.actorEmail}</span></span>
                  <span className="text-muted">{new Date(a.createdAt).toLocaleString()}</span>
                </div>
              ))}
              {audit.length === 0 && <div className="text-xs text-muted">No audit entries yet.</div>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
