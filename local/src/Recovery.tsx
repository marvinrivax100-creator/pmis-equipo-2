import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Api } from './Creative';

export function Recovery({ api, token, close }: { api: Api; token: string; close: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (token && password !== confirm) {
      setError('Las contraseñas deben coincidir.');
      return;
    }
    setBusy(true);
    try {
      if (token) {
        await api('reset-password', { token, password });
        setStatus('Contraseña actualizada. Ya puedes iniciar sesión.');
      } else {
        await api('reset-request', { email });
        setStatus('Si existe una cuenta activa, el administrador tendrá tu solicitud. El enlace se comparte por un canal privado.');
      }
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  return <main className="recovery-page">
    <section className="panel module-panel">
      <h1>{token ? 'Restablecer contraseña' : 'Recuperar contraseña'}</h1>
      {!status && <form className="module-form" onSubmit={submit}>
        {token ? <>
          <label>Nueva contraseña<input type="password" autoComplete="new-password" minLength={12}
            maxLength={128} value={password} onChange={event => setPassword(event.target.value)} required /></label>
          <label>Confirma la contraseña<input type="password" autoComplete="new-password" minLength={12}
            maxLength={128} value={confirm} onChange={event => setConfirm(event.target.value)} required /></label>
        </> : <label>Correo de la cuenta<input type="email" autoComplete="email" maxLength={254}
          value={email} onChange={event => setEmail(event.target.value)} required /></label>}
        <button className="primary" disabled={busy}>{token ? 'Guardar nueva contraseña' : 'Solicitar recuperación'}</button>
      </form>}
      {error && <p className="error" role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
      <button className="textbutton" onClick={close}>Volver a iniciar sesión</button>
    </section>
  </main>;
}
