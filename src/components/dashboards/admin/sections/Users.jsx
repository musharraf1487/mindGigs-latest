import React, { useState, useEffect } from 'react';
import { collection, onSnapshot, doc, updateDoc, query, orderBy } from 'firebase/firestore';
import { db } from '../../../../config/firebase';
import { useAuth } from '../../../../context/AuthContext';
import { adminDeleteUser } from '../../../../services/adminService';
import { Users as UsersIcon, User, Link, Shield, Mail, Plus, Search, UserCheck, UserX, RefreshCw, Trash2, Eye, BadgeCheck } from 'lucide-react';
import { VerifiedBadge } from '../../../common/VerifiedBadge';
import { FREE_VERIFICATION_LIMIT } from '../../../../services/verificationService';

function InviteModal({ onClose, notify }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('expert');

  const handleSend = (e) => {
    e.preventDefault();
    if (!email) return;
    const roleLabel = role.charAt(0).toUpperCase() + role.slice(1);
    const signupLink = `${window.location.origin}/?signup=true&role=${role}`;
    const subject = encodeURIComponent(`You're invited to join mindGigs as a ${roleLabel}!`);
    const body = encodeURIComponent(
      `Hi there,\n\nYou've been personally invited to join mindGigs as a ${roleLabel}.\n\nmindGigs is a professional platform for knowledge experts to monetize their skills, offer 1:1 sessions, subscriptions, and digital products.\n\nSign up here: ${signupLink}\n\nBest,\nThe mindGigs Team`
    );
    window.location.href = `mailto:${email}?subject=${subject}&body=${body}`;
    notify(`Invite email draft opened for ${email}`, 'success');
    onClose();
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 440, padding: 30, boxShadow: '0 24px 60px rgba(0,0,0,0.18)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
          <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'rgba(26,184,160,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Mail size={18} color="var(--teal)" />
          </div>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--gd)' }}>Invite User</h3>
        </div>
        <form onSubmit={handleSend}>
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>Email Address *</label>
            <input className="input" type="email" value={email} onChange={e => setEmail(e.target.value)}
              placeholder="user@example.com" required
              style={{ width: '100%', padding: '10px 14px', border: '1.5px solid rgba(26,184,160,0.18)', borderRadius: '8px', fontSize: '0.875rem' }} />
          </div>
          <div style={{ marginBottom: 24 }}>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>Invite As</label>
            <select value={role} onChange={e => setRole(e.target.value)}
              style={{ width: '100%', padding: '10px 14px', border: '1.5px solid rgba(26,184,160,0.18)', borderRadius: '8px', fontSize: '0.875rem', color: 'var(--ch)', background: '#fff' }}>
              <option value="expert">Expert / Creator</option>
              <option value="client">Client / Buyer</option>
            </select>
          </div>
          <div style={{ padding: '10px 14px', background: 'rgba(26,184,160,0.05)', borderRadius: 8, border: '1px solid rgba(26,184,160,0.12)', fontSize: '0.78rem', color: 'var(--teal)', marginBottom: 20 }}>
            This will open your email client with a pre-filled invite message and a direct signup link.
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            <button type="button" className="btn btn-gh" style={{ flex: 1 }} onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-gr" style={{ flex: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <Mail size={14} /> Send Invite
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function Users({ user, notify }) {
  const { currentUser, impersonate } = useAuth();
  const [liveUsers, setLiveUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterRole, setFilterRole] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterVerification, setFilterVerification] = useState('all');
  const [showInvite, setShowInvite] = useState(false);
  const [suspending, setSuspending] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [togglingProfile, setTogglingProfile] = useState(null);
  const [togglingVerified, setTogglingVerified] = useState(null);
  const [impersonatingId, setImpersonatingId] = useState(null);

  // Real-time Firestore listener
  useEffect(() => {
    const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snap) => {
      const users = snap.docs.map(d => {
        const data = d.data();
        // Display role is derived from `isExpert`, not the stored `role`.
        // Since the single-login merge one account can do both, and `role` only
        // records what they picked at signup — a buyer who later set up a
        // seller profile keeps role:'client' forever. Admin stays as-is.
        // `|| role === 'expert'` covers docs backfillIsExpert.js hasn't reached.
        const displayRole = data.role === 'admin'
          ? 'admin'
          : (data.isExpert || data.role === 'expert') ? 'expert' : 'client';
        return {
          id: d.id,
          name: data.name || 'Unknown',
          email: data.email || '',
          status: data.status || 'active',
          joined: data.createdAt ? new Date(data.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—',
          ...data,
          role: displayRole,
        };
      });
      setLiveUsers(users);
      setLoading(false);
    }, (err) => {
      console.error('Users listener error:', err);
      setLiveUsers([]);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const allUsers = liveUsers;

  const filteredUsers = allUsers.filter(u => {
    const q = searchTerm.toLowerCase();
    // Digits-only form of the query so "+1 555" matches "15550001234".
    const qDigits = searchTerm.replace(/\D/g, '');
    const matchSearch = u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (qDigits && (
        String(u.phone || '').replace(/\D/g, '').includes(qDigits) ||
        String(u.whatsapp || '').replace(/\D/g, '').includes(qDigits)
      ));
    const matchRole = filterRole === 'all' || u.role === filterRole;
    const matchStatus = filterStatus === 'all' || u.status === filterStatus;
    const matchVerification =
      filterVerification === 'all' ||
      (filterVerification === 'pending' && !u.verified && u.verificationStatus === 'pending') ||
      (filterVerification === 'verified' && !!u.verified) ||
      (filterVerification === 'unverified' && !u.verified);
    return matchSearch && matchRole && matchStatus && matchVerification;
  });

  // Requests waiting on a decision, and how many badges are out — the free-100
  // allowance is counted off the same number the expert dashboard shows.
  const pendingVerifications = allUsers.filter(u => !u.verified && u.verificationStatus === 'pending').length;
  const verifiedCount = allUsers.filter(u => u.verified).length;

  const roleCounts = allUsers.reduce((acc, u) => {
    acc[u.role] = (acc[u.role] || 0) + 1;
    return acc;
  }, {});

  /**
   * What a summary pill does when clicked. One filter dimension at a time:
   * picking a role clears any verification filter and vice versa, so a pill
   * click can never produce an empty table by silently combining with a filter
   * the admin forgot was on. Clicking the pill that's already applied clears it.
   */
  const applyPillFilter = ({ role, verification }) => {
    if (role !== undefined) {
      const alreadyOn = filterRole === role && filterVerification === 'all';
      setFilterRole(alreadyOn ? 'all' : role);
      setFilterVerification('all');
      return;
    }
    setFilterVerification(filterVerification === verification ? 'all' : verification);
    setFilterRole('all');
  };

  const handleSuspend = async (u) => {
    const newStatus = u.status === 'suspended' ? 'active' : 'suspended';
    setSuspending(u.id);
    try {
      await updateDoc(doc(db, 'users', u.id), { status: newStatus });
      notify(`${u.name} has been ${newStatus === 'suspended' ? 'suspended' : 'reactivated'}`, newStatus === 'suspended' ? 'warn' : 'success');
    } catch (e) {
      notify('Failed to update user status', 'error');
    } finally {
      setSuspending(null);
    }
  };

  const handleToggleProfile = async (u) => {
    const isActive = u.profileActive !== false;
    const newValue = !isActive;
    setTogglingProfile(u.id);
    try {
      await updateDoc(doc(db, 'users', u.id), { profileActive: newValue });
      notify(`${u.name}'s profile is now ${newValue ? 'visible' : 'hidden'} in expert listings.`, newValue ? 'success' : 'warn');
    } catch (e) {
      notify('Failed to update profile visibility', 'error');
    } finally {
      setTogglingProfile(null);
    }
  };

  /**
   * Award or take back the blue tick. `verified` is the single source of truth
   * for the badge everywhere it's drawn; `verificationStatus` only records what
   * happened to the application, so both move together.
   *
   * This is a plain client-side write: firestore.rules blocks the OWNER from
   * touching `verified`, and the catch-all admin rule lets an admin through, so
   * no privileged endpoint is involved.
   */
  const handleToggleVerified = async (u) => {
    const next = !u.verified;
    setTogglingVerified(u.id);
    try {
      await updateDoc(doc(db, 'users', u.id), {
        verified: next,
        verifiedAt: next ? new Date().toISOString() : null,
        verificationStatus: next ? 'approved' : 'none',
      });
      notify(next ? `${u.name} is now verified.` : `${u.name}'s verified badge has been removed.`, next ? 'success' : 'warn');
    } catch (e) {
      notify('Failed to update verification', 'error');
    } finally {
      setTogglingVerified(null);
    }
  };

  /** Turn down a pending request without granting anything — the expert's panel
   *  invites them to apply again rather than showing a dead end. */
  const handleDeclineVerification = async (u) => {
    setTogglingVerified(u.id);
    try {
      await updateDoc(doc(db, 'users', u.id), { verificationStatus: 'rejected' });
      notify(`${u.name}'s verification request was declined.`, 'warn');
    } catch (e) {
      notify('Failed to update verification', 'error');
    } finally {
      setTogglingVerified(null);
    }
  };

  const handleDelete = async (u) => {
    if (u.id === currentUser?.uid) {
      notify('You cannot delete your own admin account.', 'error');
      return;
    }
    const confirmed = window.confirm(
      `Permanently remove ${u.name}'s profile (${u.email})? This deletes their account and cannot be undone.`
    );
    if (!confirmed) return;

    setDeleting(u.id);
    try {
      await adminDeleteUser(u.id);
      setLiveUsers((prev) => prev.filter((x) => x.id !== u.id));
      notify(`${u.name}'s profile has been removed.`, 'success');
    } catch (e) {
      notify(e.message || 'Failed to delete user profile.', 'error');
    } finally {
      setDeleting(null);
    }
  };

  /**
   * Sign in as this user. Succeeding means this component unmounts underneath
   * us — the whole app repaints as the target — so there's no success path to
   * clean up after, only a failure one.
   */
  const handleImpersonate = async (u) => {
    const confirmed = window.confirm(
      `Log in as ${u.name} (${u.email})?\n\n` +
      `You'll see the site exactly as they do, including on any other tabs you have open, ` +
      `and anything you do will really happen on their account. ` +
      `Use the bar at the bottom of the screen to return to your admin account.`
    );
    if (!confirmed) return;

    setImpersonatingId(u.id);
    try {
      await impersonate(u.id);
    } catch (e) {
      notify(e.message || 'Failed to start the session.', 'error');
      setImpersonatingId(null);
    }
  };

  const roleIcon = (role) => {
    if (role === 'expert') return <User size={14} color="var(--gb)" />;
    if (role === 'affiliate') return <Link size={14} color="var(--teal)" />;
    if (role === 'admin') return <Shield size={14} color="var(--gd)" />;
    return <User size={14} color="var(--mu)" />;
  };

  const roleColor = { expert: 'var(--gb)', affiliate: 'var(--teal)', admin: 'var(--gd)', client: 'var(--mu)' };
  const roleBg = { expert: 'rgba(255,155,81,0.08)', affiliate: 'rgba(26,184,160,0.08)', admin: 'rgba(37,52,63,0.08)', client: 'rgba(0,0,0,0.04)' };

  return (
    <div>
      {showInvite && <InviteModal onClose={() => setShowInvite(false)} notify={notify} />}

      {/* Header */}
      <div style={{ marginBottom: '28px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <h2 style={{ fontFamily: 'var(--fu)', fontSize: '1.35rem', fontWeight: 700, color: 'var(--gd)', marginBottom: '4px' }}>User Management</h2>
          <p style={{ fontSize: '0.875rem', color: 'var(--mu)' }}>Manage platform users, permissions, and status</p>
        </div>
        <button onClick={() => setShowInvite(true)}
          style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '9px 18px', background: 'var(--teal)', color: '#fff', borderRadius: '8px', fontFamily: 'var(--fu)', fontWeight: 600, fontSize: '0.82rem', cursor: 'pointer' }}>
          <Plus size={14} /> Invite User
        </button>
      </div>

      {/* Summary pills — every one is a filter shortcut, and clicking the
          active one clears it again, so a pill can never leave the table in a
          state the pills themselves can't undo. They drive the same two filter
          selects below, which stay in sync. */}
      <div style={{ display: 'flex', gap: '10px', marginBottom: '20px', flexWrap: 'wrap' }}>
        {[
          { key: 'expert', label: 'Experts', count: roleCounts.expert || 0, accent: 'var(--gb)', icon: <User size={12} color="var(--gb)" />, active: filterRole === 'expert' && filterVerification === 'all', apply: () => applyPillFilter({ role: 'expert' }) },
          // Kept post-merge purely to surface stragglers the migration missed —
          // this should read 0. Anything here still needs role flipping to client.
          { key: 'affiliate', label: 'Affiliates (legacy)', count: roleCounts.affiliate || 0, accent: 'var(--teal)', icon: <Link size={12} color="var(--teal)" />, active: filterRole === 'affiliate' && filterVerification === 'all', apply: () => applyPillFilter({ role: 'affiliate' }) },
          { key: 'client', label: 'Clients', count: roleCounts.client || 0, accent: 'var(--mu)', icon: <UsersIcon size={12} color="var(--mu)" />, active: filterRole === 'client' && filterVerification === 'all', apply: () => applyPillFilter({ role: 'client' }) },
          {
            key: 'total', label: 'Total', count: allUsers.length, accent: 'var(--gd)',
            icon: <UsersIcon size={12} color="var(--gd)" />,
            // "Total" is the reset: it's only lit when nothing is filtered.
            active: filterRole === 'all' && filterVerification === 'all' && filterStatus === 'all',
            apply: () => { setFilterRole('all'); setFilterVerification('all'); setFilterStatus('all'); },
            trailing: loading ? <RefreshCw size={10} color="var(--mu)" style={{ animation: 'spin 1s linear infinite' }} /> : null,
          },
          {
            key: 'verified', label: `Verified / ${FREE_VERIFICATION_LIMIT} free`, count: verifiedCount, accent: '#1d9bf0',
            icon: <VerifiedBadge size={13} title="Verified experts" />,
            active: filterVerification === 'verified',
            apply: () => applyPillFilter({ verification: 'verified' }),
          },
          // Only worth a pill when there's something to act on.
          ...(pendingVerifications > 0 ? [{
            key: 'pending', label: 'Verification requests', count: pendingVerifications, accent: 'var(--gb)',
            icon: <BadgeCheck size={13} color="var(--gb)" />,
            active: filterVerification === 'pending',
            apply: () => applyPillFilter({ verification: 'pending' }),
            highlight: true,
          }] : []),
        ].map(({ key, label, count, accent, icon, active, apply, trailing, highlight }) => (
          <button
            key={key}
            type="button"
            onClick={apply}
            title={active ? 'Clear this filter' : `Show ${label.toLowerCase()}`}
            style={{
              display: 'flex', alignItems: 'center', gap: 8, padding: '8px 16px',
              borderRadius: '8px', cursor: 'pointer', font: 'inherit', textAlign: 'left',
              background: active ? 'rgba(26,184,160,0.08)' : highlight ? 'rgba(255,155,81,0.08)' : '#fff',
              border: active
                ? '1px solid var(--teal)'
                : highlight ? '1px solid rgba(255,155,81,0.28)' : '1px solid rgba(0,0,0,0.06)',
              boxShadow: active ? 'none' : '0 1px 4px rgba(0,0,0,0.04)',
              transition: 'background 0.15s, border-color 0.15s',
            }}
          >
            {icon}
            <span style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '1rem', color: highlight ? accent : 'var(--gd)' }}>{count}</span>
            <span style={{ fontSize: '0.78rem', color: highlight ? accent : 'var(--mu)' }}>{label}</span>
            {trailing}
          </button>
        ))}
      </div>

      {/* Search & Filter Bar */}
      <div style={{ display: 'flex', gap: '10px', marginBottom: '20px' }}>
        <div style={{ flex: 1, position: 'relative' }}>
          <Search size={14} color="var(--mu)" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
          <input type="text" placeholder="Search by name, email or number…" value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            style={{ width: '100%', padding: '10px 14px 10px 34px', border: '1.5px solid rgba(0,0,0,0.08)', borderRadius: '8px', fontSize: '0.875rem', fontFamily: 'var(--fb)', background: '#fff', outline: 'none', color: 'var(--ch)' }} />
        </div>
        <select value={filterRole} onChange={e => setFilterRole(e.target.value)}
          style={{ padding: '10px 14px', border: '1.5px solid rgba(0,0,0,0.08)', borderRadius: '8px', background: '#fff', fontSize: '0.875rem', cursor: 'pointer', color: 'var(--ch)' }}>
          <option value="all">All Roles</option>
          <option value="expert">Experts</option>
          <option value="client">Clients</option>
          <option value="affiliate">Affiliates (legacy)</option>
        </select>
        <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
          style={{ padding: '10px 14px', border: '1.5px solid rgba(0,0,0,0.08)', borderRadius: '8px', background: '#fff', fontSize: '0.875rem', cursor: 'pointer', color: 'var(--ch)' }}>
          <option value="all">All Status</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
        <select value={filterVerification} onChange={e => setFilterVerification(e.target.value)}
          style={{ padding: '10px 14px', border: '1.5px solid rgba(0,0,0,0.08)', borderRadius: '8px', background: '#fff', fontSize: '0.875rem', cursor: 'pointer', color: 'var(--ch)' }}>
          <option value="all">All Verification</option>
          <option value="pending">Pending requests</option>
          <option value="verified">Verified</option>
          <option value="unverified">Not verified</option>
        </select>
      </div>

      {/* Users Table */}
      <div className="table-wrap">
        <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(0,0,0,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)' }}>
            Users <span style={{ fontWeight: 400, color: 'var(--mu)', fontSize: '0.82rem' }}>({filteredUsers.length})</span>
          </div>
          {loading && <span style={{ fontSize: '0.75rem', color: 'var(--mu)' }}>Syncing...</span>}
        </div>
        {filteredUsers.length > 0 ? (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Email</th>
                  <th>Contact</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Verified</th>
                  <th>Profile</th>
                  <th>Joined</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u, i) => (
                  <tr key={u.id || i}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div style={{ width: 34, height: 34, borderRadius: '50%', background: roleBg[u.role] || 'rgba(0,0,0,0.04)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          {roleIcon(u.role)}
                        </div>
                        <span style={{ fontWeight: 600, color: 'var(--ch)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          {u.name}
                          {u.verified && <VerifiedBadge size={13} />}
                        </span>
                      </div>
                    </td>
                    <td style={{ color: 'var(--mu)', fontSize: '0.82rem' }}>{u.email}</td>
                    <td style={{ color: 'var(--mu)', fontSize: '0.82rem' }}>
                      {(() => {
                        // Two places a number can live: `phone` (set by any
                        // account in General settings) and `whatsapp` (the
                        // expert's contact number, digits-only). Show whichever
                        // exist; a WA tag marks the WhatsApp one and links to it.
                        const phone = String(u.phone || '').trim();
                        const wa = String(u.whatsapp || '').trim();
                        const waDigits = wa.replace(/\D/g, '');
                        if (!phone && !waDigits) return '—';
                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, whiteSpace: 'nowrap' }}>
                            {phone && (
                              <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} style={{ color: 'inherit', textDecoration: 'none' }}>{phone}</a>
                            )}
                            {waDigits && waDigits !== phone.replace(/\D/g, '') && (
                              <a
                                href={`https://wa.me/${waDigits}`}
                                target="_blank"
                                rel="noreferrer"
                                style={{ color: 'inherit', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 5 }}
                              >
                                +{waDigits}
                                <span style={{ fontSize: '0.6rem', fontWeight: 700, color: 'var(--teal)', border: '1px solid rgba(26,184,160,0.35)', borderRadius: 4, padding: '0 4px' }}>WA</span>
                              </a>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td>
                      <span style={{ padding: '3px 10px', borderRadius: '100px', fontSize: '0.72rem', fontWeight: 700, fontFamily: 'var(--fu)', textTransform: 'capitalize', background: roleBg[u.role], color: roleColor[u.role] }}>
                        {u.role}
                      </span>
                    </td>
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '3px 10px', borderRadius: '100px', fontSize: '0.72rem', fontWeight: 600, background: u.status === 'suspended' ? 'rgba(232,68,68,0.08)' : 'rgba(26,184,160,0.08)', color: u.status === 'suspended' ? '#e84444' : 'var(--teal)' }}>
                        {u.status === 'suspended' ? <UserX size={10} /> : <UserCheck size={10} />} {u.status}
                      </span>
                    </td>
                    <td>
                      {u.role === 'expert' ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <button
                            disabled={togglingVerified === u.id}
                            onClick={() => handleToggleVerified(u)}
                            title={u.verified ? 'Remove the blue tick' : 'Award the blue tick'}
                            style={{
                              padding: '5px 10px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer',
                              background: u.verified ? 'rgba(29,155,240,0.1)' : 'rgba(0,0,0,0.04)',
                              color: u.verified ? '#1d9bf0' : 'var(--mu)',
                              border: u.verified ? '1px solid rgba(29,155,240,0.3)' : '1px solid rgba(0,0,0,0.08)',
                              display: 'flex', alignItems: 'center', gap: 5,
                            }}>
                            {togglingVerified === u.id
                              ? '...'
                              : u.verified
                                ? <><VerifiedBadge size={12} title="Verified" /> Verified</>
                                : <><BadgeCheck size={12} /> Verify</>}
                          </button>
                          {/* A request the admin hasn't ruled on yet — the only
                              place the pending state is actionable. */}
                          {!u.verified && u.verificationStatus === 'pending' && (
                            <>
                              <span style={{ padding: '3px 8px', borderRadius: '100px', fontSize: '0.68rem', fontWeight: 700, background: 'rgba(255,155,81,0.1)', color: 'var(--gb)' }}>
                                Requested
                              </span>
                              <button
                                disabled={togglingVerified === u.id}
                                onClick={() => handleDeclineVerification(u)}
                                title="Decline this request"
                                style={{
                                  padding: '4px 8px', borderRadius: '6px', fontSize: '0.7rem', fontWeight: 600, cursor: 'pointer',
                                  background: 'transparent', color: 'var(--mu)', border: '1px solid rgba(0,0,0,0.08)',
                                }}>
                                Decline
                              </button>
                            </>
                          )}
                          {!u.verified && u.verificationStatus === 'rejected' && (
                            <span style={{ fontSize: '0.7rem', color: 'var(--mu)' }}>declined</span>
                          )}
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.75rem', color: 'var(--mu)' }}>—</span>
                      )}
                    </td>
                    <td>
                      {u.role === 'expert' ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div
                            onClick={() => togglingProfile !== u.id && handleToggleProfile(u)}
                            title={u.profileActive === false ? 'Hidden from expert listings' : 'Visible in expert listings'}
                            style={{
                              width: 38, height: 21, borderRadius: 11, cursor: togglingProfile === u.id ? 'wait' : 'pointer',
                              transition: 'background 0.2s', position: 'relative', flexShrink: 0,
                              background: u.profileActive === false ? 'rgba(0,0,0,0.15)' : 'var(--teal)',
                              opacity: togglingProfile === u.id ? 0.6 : 1,
                            }}
                          >
                            <div style={{
                              position: 'absolute', top: 2.5, left: u.profileActive === false ? 3 : 20,
                              width: 16, height: 16, borderRadius: '50%', background: '#fff',
                              transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
                            }} />
                          </div>
                          <span style={{ fontSize: '0.72rem', fontWeight: 600, color: u.profileActive === false ? 'var(--mu)' : 'var(--teal)' }}>
                            {u.profileActive === false ? 'Off' : 'On'}
                          </span>
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.75rem', color: 'var(--mu)' }}>—</span>
                      )}
                    </td>
                    <td style={{ color: 'var(--mu)', fontSize: '0.82rem' }}>{u.joined}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          disabled={suspending === u.id}
                          onClick={() => handleSuspend(u)}
                          style={{
                            padding: '5px 12px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer',
                            background: u.status === 'suspended' ? 'rgba(26,184,160,0.08)' : 'rgba(232,68,68,0.07)',
                            color: u.status === 'suspended' ? 'var(--teal)' : '#e84444',
                            border: u.status === 'suspended' ? '1px solid rgba(26,184,160,0.18)' : '1px solid rgba(232,68,68,0.15)',
                            display: 'flex', alignItems: 'center', gap: 4,
                          }}>
                          {suspending === u.id ? '...' : u.status === 'suspended'
                            ? <><UserCheck size={11} /> Reactivate</>
                            : <><UserX size={11} /> Suspend</>}
                        </button>
                        {u.id !== currentUser?.uid && u.role !== 'admin' && (
                          <button
                            disabled={impersonatingId === u.id}
                            onClick={() => handleImpersonate(u)}
                            title="View the site as this user"
                            style={{
                              padding: '5px 12px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer',
                              background: 'rgba(37,52,63,0.06)', color: 'var(--gd)', border: '1px solid rgba(37,52,63,0.14)',
                              display: 'flex', alignItems: 'center', gap: 4,
                            }}>
                            {impersonatingId === u.id ? '...' : <><Eye size={11} /> Log in as</>}
                          </button>
                        )}
                        {u.id !== currentUser?.uid && (
                          <button
                            disabled={deleting === u.id}
                            onClick={() => handleDelete(u)}
                            title="Permanently remove this profile"
                            style={{
                              padding: '5px 12px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer',
                              background: 'rgba(232,68,68,0.07)', color: '#e84444', border: '1px solid rgba(232,68,68,0.15)',
                              display: 'flex', alignItems: 'center', gap: 4,
                            }}>
                            {deleting === u.id ? '...' : <><Trash2 size={11} /> Delete</>}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--mu)' }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
              <UsersIcon size={48} color="rgba(0,0,0,0.1)" />
            </div>
            <div style={{ fontFamily: 'var(--fu)', fontWeight: 600 }}>No users found</div>
            <div style={{ fontSize: '0.82rem', marginTop: '4px' }}>Try adjusting your filters</div>
          </div>
        )}
      </div>
    </div>
  );
}
