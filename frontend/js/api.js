const requisicoesGet = new Map();

/** Reaproveita somente GETs que já estão em andamento; não mantém dados obsoletos em cache. */
export async function api(path, { method = 'GET', body } = {}) {
  const verbo = method.toUpperCase();
  const chave = verbo === 'GET' ? path : null;
  if (chave && requisicoesGet.has(chave)) return requisicoesGet.get(chave);

  const requisicao = (async () => {
    let res;
    try {
      res = await fetch(`/api${path}`, {
        method: verbo,
        headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), 'X-Requested-With': 'confamily' },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new Error('Sem conexão com o servidor.');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && !path.startsWith('/auth/login')) location.href = '/login.html';
      if (data.trocar_senha) location.href = '/pages/senha.html';
      throw new Error(data.erro || 'Não foi possível concluir.');
    }
    return data;
  })();

  if (chave) {
    requisicoesGet.set(chave, requisicao);
    try { return await requisicao; }
    finally { if (requisicoesGet.get(chave) === requisicao) requisicoesGet.delete(chave); }
  }
  return requisicao;
}
