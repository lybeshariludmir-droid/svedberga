import React, { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../AuthContext'
import { readScopedJson, writeScopedJson } from '../utils/tenantStorage'

const CHAT_KEY = 'sved_chat_messages'

function loadMessages() {
  try {
    const parsed = readScopedJson(CHAT_KEY, [])
    return Array.isArray(parsed) ? parsed : []
  } catch (_e) {
    return []
  }
}

function saveMessages(messages) {
  writeScopedJson(CHAT_KEY, messages)
}

function formatTime(iso) {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } catch (_e) {
    return '--:--'
  }
}

export default function ChatPanel() {
  const { users, current } = useAuth()
  const [mode, setMode] = useState('group')
  const [groupRoom, setGroupRoom] = useState('all-staff')
  const [dmTarget, setDmTarget] = useState('')
  const [text, setText] = useState('')
  const [messages, setMessages] = useState(loadMessages)

  useEffect(() => {
    saveMessages(messages)
  }, [messages])

  const contacts = useMemo(() => {
    const me = current?.username || ''
    return users.filter((u) => u.username !== me)
  }, [users, current])

  useEffect(() => {
    if (!dmTarget && contacts.length > 0) {
      setDmTarget(contacts[0].username)
    }
  }, [contacts, dmTarget])

  const visibleMessages = useMemo(() => {
    if (!current) return []
    const me = current.username

    if (mode === 'group') {
      return messages.filter((m) => m.type === 'group' && (m.room || 'all-staff') === groupRoom)
    }

    if (!dmTarget) return []
    return messages.filter((m) => {
      if (m.type !== 'dm') return false
      const sentByMe = m.from === me && m.to === dmTarget
      const receivedByMe = m.from === dmTarget && m.to === me
      return sentByMe || receivedByMe
    })
  }, [messages, mode, dmTarget, current, groupRoom])

  function sendMessage(e) {
    e.preventDefault()
    const value = text.trim()
    if (!value || !current) return

    if (mode === 'dm' && !dmTarget) return

    const msg = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      type: mode === 'group' ? 'group' : 'dm',
      from: current.username,
      to: mode === 'dm' ? dmTarget : null,
      room: mode === 'group' ? groupRoom : null,
      text: value,
      createdAt: new Date().toISOString()
    }

    setMessages((prev) => [...prev, msg])
    setText('')
  }

  if (!current) {
    return (
      <div className="chat-panel">
        <h4>Chat</h4>
        <div style={{ fontSize: 13, color: '#49627b' }}>Login first to use chat.</div>
      </div>
    )
  }

  return (
    <div className="chat-panel">
      <h4 style={{ margin: '0 0 6px 0' }}>Chat</h4>

      <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
        <button
          className="secondary"
          onClick={() => setMode('group')}
          style={{ border: mode === 'group' ? '2px solid #2d6ea8' : undefined }}
        >
          Group
        </button>
        <button
          className="secondary"
          onClick={() => setMode('dm')}
          style={{ border: mode === 'dm' ? '2px solid #2d6ea8' : undefined }}
        >
          DM
        </button>
      </div>

      {mode === 'dm' && (
        <div style={{ marginBottom: 6 }}>
          <div style={{ fontSize: 12, color: '#49627b', marginBottom: 3 }}>Send to:</div>
          <select
            value={dmTarget}
            onChange={(e) => setDmTarget(e.target.value)}
            style={{ width: '100%', padding: '5px 7px' }}
          >
            {contacts.map((u) => (
              <option key={u.username} value={u.username}>
                {u.username} ({u.platform || 'web'})
              </option>
            ))}
          </select>
        </div>
      )}

      {mode === 'group' && (
        <div style={{ marginBottom: 6 }}>
          <div style={{ fontSize: 12, color: '#49627b', marginBottom: 3 }}>Group room:</div>
          <select
            value={groupRoom}
            onChange={(e) => setGroupRoom(e.target.value)}
            style={{ width: '100%', padding: '5px 7px' }}
          >
            <option value="all-staff">All Staff</option>
            <option value="web-team">Web Team</option>
            <option value="mobile-team">Mobile Team</option>
          </select>
        </div>
      )}

      <div style={{ marginBottom: 6, fontSize: 12, color: '#49627b' }}>
        {mode === 'group' ? `Room: ${groupRoom}` : `DM: ${current.username} ↔ ${dmTarget || '-'}`}
      </div>

      <div
        style={{
          height: 200,
          overflowY: 'auto',
          border: '1px solid #b7d2ec',
          borderRadius: 6,
          background: '#fff',
          padding: 6,
          marginBottom: 6
        }}
      >
        {visibleMessages.length === 0 && (
          <div style={{ fontSize: 12, color: '#6c8297' }}>
            No messages yet.
          </div>
        )}

        {visibleMessages.map((m) => {
          const mine = m.from === current.username
          return (
            <div
              key={m.id}
              style={{
                marginBottom: 4,
                display: 'flex',
                justifyContent: mine ? 'flex-end' : 'flex-start'
              }}
            >
              <div
                style={{
                  maxWidth: '88%',
                  background: mine ? '#dff0ff' : '#f2f6fb',
                  border: '1px solid #c8dced',
                  borderRadius: 8,
                  padding: '5px 7px'
                }}
              >
                <div style={{ fontSize: 11, color: '#4f6780', marginBottom: 2 }}>
                  {m.from} • {formatTime(m.createdAt)}
                </div>
                <div style={{ fontSize: 13, color: '#173651', wordBreak: 'break-word' }}>{m.text}</div>
              </div>
            </div>
          )
        })}
      </div>

      <form onSubmit={sendMessage} style={{ display: 'flex', gap: 6 }}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={mode === 'group' ? 'Write to all staff...' : `Write to ${dmTarget || 'user'}...`}
          style={{ flex: 1, padding: '6px 7px', border: '1px solid #a8c6e2', borderRadius: 6 }}
        />
        <button className="primary" type="submit">Send</button>
      </form>

      <div style={{ marginTop: 8, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <div>
          <div style={{ fontSize: 12, color: '#49627b' }}>Users</div>
          <ul style={{ margin: '4px 0 0 14px', padding: 0, lineHeight: 1.25 }}>
            {users.map((u) => (
              <li key={u.username} style={{ fontSize: 12, color: '#294766' }}>
                {u.username}{u.username === current.username ? ' (you)' : ''} {u.platform ? `• ${u.platform}` : ''}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <div style={{ fontSize: 12, color: '#49627b' }}>Group members</div>
          <ul style={{ margin: '4px 0 0 14px', padding: 0, lineHeight: 1.25 }}>
            {users
              .filter((u) => {
                if (groupRoom === 'all-staff') return true
                if (groupRoom === 'web-team') return (u.platform || 'web') === 'web'
                return (u.platform || 'web') === 'mobile'
              })
              .map((u) => (
                <li key={`room-${groupRoom}-${u.username}`} style={{ fontSize: 12, color: '#294766' }}>
                  {u.username} {u.platform ? `• ${u.platform}` : ''}
                </li>
              ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
