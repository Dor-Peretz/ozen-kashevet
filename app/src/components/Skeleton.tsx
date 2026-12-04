/** Placeholder shapes shown while something loads, so the layout doesn't jump. */
export function SkeletonRows({ count = 5, lines = 2 }: { count?: number; lines?: number }) {
  return (
    <div className="sk-rows" aria-busy="true" aria-label="טוען…">
      {Array.from({ length: count }, (_, i) => (
        <div className="sk-row" key={i}>
          <div className="sk sk-time" />
          <div className="sk-body">
            {Array.from({ length: lines }, (_, j) => (
              <div key={j} className="sk sk-line" style={{ width: `${j === 0 ? 55 + ((i * 17) % 30) : 80 - ((i * 11) % 25)}%` }} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function AppSkeleton() {
  return (
    <div className="app" aria-busy="true" aria-label="טוען…">
      <aside className="sidebar">
        <div className="brand">
          <div className="sk" style={{ width: 36, height: 36, borderRadius: 10 }} />
          <div className="sk-head" style={{ flex: 1 }}>
            <div className="sk sk-line" style={{ width: '60%' }} />
            <div className="sk sk-line" style={{ width: '80%', height: 10 }} />
          </div>
        </div>
        <div className="sk-side">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="sk" />
          ))}
        </div>
      </aside>
      <main className="main">
        <div className="recording">
          <div className="sk-head">
            <div className="sk" style={{ width: 140, height: 26 }} />
            <div className="sk sk-line" style={{ width: 260 }} />
          </div>
          <div className="card player-card">
            <div className="sk sk-wave" />
            <div className="sk sk-wave detail" />
            <div className="sk sk-line" style={{ width: '40%', height: 36 }} />
          </div>
          <div className="panels">
            <section className="panel"><SkeletonRows /></section>
            <section className="panel"><SkeletonRows count={8} lines={1} /></section>
          </div>
        </div>
      </main>
    </div>
  );
}
