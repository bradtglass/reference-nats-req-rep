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
    <div className="App" style={{ padding: "20px", fontFamily: "sans-serif" }}>
      <h1>NATS Req/Reply Reference Architecture Monitor</h1>
      <p style={{ color: "#666", marginBottom: "20px" }}>
        Monitor system under load. Watch how many requests fail fast (no replyers), 
        timeout (replyer crashed), or get retried when the system is busy (503).
      </p>
      
      <div style={{ display: "flex", gap: "10px", marginBottom: "20px" }}>
        <button onClick={() => runTest('Normal')}>Run Normal Load (50 reqs)</button>
        <button onClick={() => runTest('High')}>Run High Load (2000 reqs)</button>
        <button onClick={() => runTest('Extreme')}>Run Extreme Load (10000 reqs)</button>
        <button onClick={() => runTest('NoReplyers')}>Run No Replyers (Fail Fast)</button>
        <button onClick={() => runTest('Crash')}>Run Replyer Crash (Timeout)</button>
      </div>

      <div style={{ display: "flex", gap: "40px" }}>
        <div style={{ flex: 1 }}>
          <h2>Running Tests ({runningTests.length})</h2>
          <ul>
            {runningTests.map(t => (
              <li key={t.runId}>{t.type} - {t.runId}</li>
            ))}
          </ul>
        </div>
        
        <div style={{ flex: 2 }}>
          <h2>Completed Test Results</h2>
          <table style={{ width: "100%", textAlign: "left", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid #ccc" }}>
                <th>Type</th>
                <th>Expected</th>
                <th>Success</th>
                <th>Fail Fast</th>
                <th>Timeout</th>
                <th>Retry Exhausted</th>
                <th>Retries Done</th>
                <th>Valid?</th>
                <th>Run ID</th>
              </tr>
            </thead>
            <tbody>
              {results.map(r => (
                <tr key={r.runId} style={{ borderBottom: "1px solid #eee", backgroundColor: r.isValid ? "transparent" : "#ffebee" }}>
                  <td>{r.type}</td>
                  <td>{r.totalEvents}</td>
                  <td style={{ color: "green" }}>{r.success}</td>
                  <td style={{ color: "red" }}>{r.failFast}</td>
                  <td style={{ color: "orange" }}>{r.timeout}</td>
                  <td style={{ color: "purple" }}>{r.retryExhausted}</td>
                  <td style={{ color: "blue" }}>{r.retriesDone}</td>
                  <td>{r.isValid ? "✅" : "❌"}</td>
                  <td style={{ fontSize: "0.8em", color: "#666" }}>{r.runId}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default App;
