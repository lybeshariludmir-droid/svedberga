import React, { useState } from 'react'
import { useAuth } from '../AuthContext'

export default function Login() {
  const { login, companies, getCompanyAdminInvite, acceptCompanyAdminInvite } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [companyId, setCompanyId] = useState(() => (companies && companies[0] ? companies[0].id : ''))
  const [error, setError] = useState(null)
  const [inviteToken, setInviteToken] = useState('')
  const [invitePassword, setInvitePassword] = useState('')

  function submit(e) {
    e.preventDefault()
    const res = login(username.trim(), password, companyId)
    if (!res.ok) setError(res.error)
    else setError(null)
  }

  React.useEffect(() => {
    if (!companyId && companies?.length) setCompanyId(companies[0].id)
  }, [companies, companyId])

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const token = params.get('inviteToken') || ''
    if (token) setInviteToken(token)
  }, [])

  const invite = inviteToken ? getCompanyAdminInvite(inviteToken) : null

  return (
    <form onSubmit={submit} className="login">
      <label>Username</label>
      <input value={username} onChange={e => setUsername(e.target.value)} />
      <label>Password</label>
      <input type="password" value={password} onChange={e => setPassword(e.target.value)} />
      <label>Company</label>
      <select value={companyId} onChange={e => setCompanyId(e.target.value)}>
        {(companies || []).map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
      </select>
      <div style={{display:'flex',gap:8,marginTop:8}}>
        <button className="primary" type="submit">Login</button>
      </div>
      {error && <div style={{color:'red',marginTop:8}}>{error}</div>}

      {inviteToken && (
        <div style={{ marginTop: 12, padding: 10, border: '1px solid #cfe3ff', borderRadius: 8, background: '#f6fbff' }}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Company Admin Invite</div>
          {!invite && <div style={{ color: '#a73737' }}>Invite is invalid/expired/already used.</div>}
          {invite && (
            <>
              <div style={{ fontSize: 12, marginBottom: 6 }}>Company: <strong>{invite.companyId}</strong> | Username: <strong>{invite.username}</strong></div>
              <input type="password" placeholder="Set new password" value={invitePassword} onChange={(e) => setInvitePassword(e.target.value)} />
              <div style={{ marginTop: 6 }}>
                <button className="primary" type="button" onClick={() => {
                  const res = acceptCompanyAdminInvite(inviteToken, invitePassword)
                  if (!res.ok) setError(res.error)
                  else {
                    setError(null)
                    const clean = `${window.location.origin}${window.location.pathname}${window.location.hash || ''}`
                    window.history.replaceState({}, '', clean)
                    setInviteToken('')
                  }
                }}>Accept Invite</button>
              </div>
            </>
          )}
        </div>
      )}
    </form>
  )
}
