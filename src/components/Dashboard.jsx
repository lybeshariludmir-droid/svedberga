import React, { useMemo } from 'react'

export default function Dashboard() {
  const stats = useMemo(() => ({
    totalOrders: 12,
    activeOrders: 5,
    completedToday: 3,
    delayedOrders: 2,
    totalClients: 18,
    revenue: '$12,450',
    teamMembers: 8,
    tasksCompleted: 34
  }), [])

  return (
    <div className="dashboard">
      <h2>Dashboard Overview</h2>
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-number">{stats.totalOrders}</div>
          <div className="stat-label">Total Orders</div>
        </div>
        <div className="stat-card">
          <div className="stat-number">{stats.activeOrders}</div>
          <div className="stat-label">Active Orders</div>
        </div>
        <div className="stat-card">
          <div className="stat-number">{stats.completedToday}</div>
          <div className="stat-label">Completed Today</div>
        </div>
        <div className="stat-card">
          <div className="stat-number">{stats.delayedOrders}</div>
          <div className="stat-label">Delayed Orders</div>
        </div>
        <div className="stat-card">
          <div className="stat-number">{stats.totalClients}</div>
          <div className="stat-label">Total Clients</div>
        </div>
        <div className="stat-card">
          <div className="stat-number">{stats.revenue}</div>
          <div className="stat-label">Monthly Revenue</div>
        </div>
        <div className="stat-card">
          <div className="stat-number">{stats.teamMembers}</div>
          <div className="stat-label">Team Members</div>
        </div>
        <div className="stat-card">
          <div className="stat-number">{stats.tasksCompleted}</div>
          <div className="stat-label">Tasks Completed</div>
        </div>
      </div>

      <div className="dashboard-sections">
        <section>
          <h3>Recent Activity</h3>
          <ul className="activity-list">
            <li><strong>Order #o1</strong> - Plantering (Anders) marked complete</li>
            <li><strong>Order #o2</strong> - Delivery (Maria) in progress</li>
            <li><strong>User Added</strong> - Johan Svensson registered</li>
            <li><strong>Alert</strong> - Order #o3 is delayed</li>
          </ul>
        </section>
        
        <section>
          <h3>Quick Actions</h3>
          <div className="action-buttons">
            <button className="primary">Create New Order</button>
            <button className="secondary">View Reports</button>
            <button className="secondary">schedule Workers</button>
          </div>
        </section>
      </div>
    </div>
  )
}
