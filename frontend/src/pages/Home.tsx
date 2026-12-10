import { useAuth } from '../auth';

export function Home() {
  const { user, logout } = useAuth();
  return (
    <div className="shell">
      <header>
        <strong>Gestión</strong>
        <span>{user?.name} ({user?.role})</span>
        <button onClick={logout}>Salir</button>
      </header>
      <main>
        <h2>Inicio</h2>
        <p>Los módulos se van a agregar a medida que avance la especificación funcional.</p>
      </main>
    </div>
  );
}
