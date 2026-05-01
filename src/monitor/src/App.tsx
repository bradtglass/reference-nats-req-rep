import { useEffect, useState } from 'react';
import * as signalR from '@microsoft/signalr';
import './App.css';

interface TestResult {
  runId: string;
  type: string;
  success: number;
  failFast: number;
  timeout: number;
  retryExhausted: number;
  retriesDone: number;
  totalEvents: number;
  isValid: boolean;
}

function App() {
  const [connection, setConnection] = useState<signalR.HubConnection | null>(null);
  const [runningTests, setRunningTests] = useState<{runId: string, type: string}[]>([]);
  const [results, setResults] = useState<TestResult[]>([]);

  useEffect(() => {
    const newConnection = new signalR.HubConnectionBuilder()
      .withUrl("/hubs/tests")
      .withAutomaticReconnect()
      .build();

    setConnection(newConnection);
  }, []);

  useEffect(() => {
    if (connection) {
      connection.start()
        .then(() => {
          console.log('Connected to SignalR!');
          
          connection.on('TestStarted', (msg: {runId: string, type: string}) => {
            setRunningTests(prev => [...prev, msg]);
          });

          connection.on('TestCompleted', (msg: TestResult) => {
            setRunningTests(prev => prev.filter(t => t.runId !== msg.runId));
            setResults(prev => [msg, ...prev]);
          });
        })
        .catch(e => console.log('Connection failed: ', e));
    }
  }, [connection]);

  const runTest = async (type: string) => {
    try {
      const response = await fetch('/api/tests/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ type })
      });
      if (!response.ok) {
        console.error("Failed to start test");
      }
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="app-container">
      <header className="header">
        <h1>NATS Req/Reply Reference Architecture Monitor</h1>
        <p>
          Monitor system under load. Watch how many requests fail fast (no replyers), 
          timeout (replyer crashed), or get retried when the system is busy (503).
        </p>
      </header>
      
      <div className="controls">
        <button className="btn" onClick={() => runTest('Normal')}>Normal Load (50 reqs)</button>
        <button className="btn btn-primary" onClick={() => runTest('High')}>High Load (2000 reqs)</button>
        <button className="btn" onClick={() => runTest('Extreme')}>Extreme Load (10000 reqs)</button>
        <button className="btn" onClick={() => runTest('NoReplyers')}>No Replyers (Fail Fast)</button>
        <button className="btn" onClick={() => runTest('Crash')}>Replyer Crash (Timeout)</button>
      </div>

      <div className="dashboard">
        <div className="glass-panel">
          <h2>
            Running Tests
            {runningTests.length > 0 && <span className="badge">{runningTests.length}</span>}
          </h2>
          {runningTests.length === 0 ? (
            <div className="empty-state">No tests running</div>
          ) : (
            <ul className="running-list">
              {runningTests.map((t, i) => (
                <li key={`${t.runId}-${i}`} className="running-item" style={{ animationDelay: `${i * 0.1}s` }}>
                  <div className="running-item-header">
                    <span className="running-type">
                      <div className="pulse"></div>
                      {t.type} Load
                    </span>
                  </div>
                  <span className="run-id">{t.runId}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        
        <div className="glass-panel" style={{ overflow: 'hidden' }}>
          <h2>Completed Test Results</h2>
          {results.length === 0 ? (
            <div className="empty-state">No completed tests yet. Run a test above to see results.</div>
          ) : (
            <div className="results-table-container">
              <table className="results-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Expected</th>
                    <th>Success</th>
                    <th>Fail Fast</th>
                    <th>Timeout</th>
                    <th>Retry Exhausted</th>
                    <th>Retries Done</th>
                    <th>Valid</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((r, i) => (
                    <tr key={`${r.runId}-${i}`} className={r.isValid ? "" : "invalid"} style={{ animationDelay: `${i * 0.05}s` }}>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                          <span>{r.type}</span>
                          <span className="run-id" style={{ fontSize: '0.65rem' }}>{r.runId.substring(0, 8)}...</span>
                        </div>
                      </td>
                      <td><span className="stat-pill stat-neutral">{r.totalEvents}</span></td>
                      <td><span className="stat-pill stat-success">{r.success}</span></td>
                      <td><span className="stat-pill stat-fail">{r.failFast}</span></td>
                      <td><span className="stat-pill stat-timeout">{r.timeout}</span></td>
                      <td><span className="stat-pill stat-fail">{r.retryExhausted}</span></td>
                      <td><span className="stat-pill stat-retry">{r.retriesDone}</span></td>
                      <td>
                        <span className="status-icon" title={r.isValid ? "Valid Results" : "Invalid Results"}>
                          {r.isValid ? "✅" : "❌"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default App;
