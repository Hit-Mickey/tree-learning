export const DEFAULT_MODEL = 'default';
export const DEFAULT_MODELS = [{ id: DEFAULT_MODEL, label: '本机默认', efforts: [] }];
export const BACKENDS = ['claude', 'codex'];
export const modelId = (v) => typeof v === 'string' && /^(?!-)[^\s\x00-\x1f\x7f]{1,512}$/u.test(v);
export const EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];

// 首页、学习页和发送请求共用同一份短缓存。
export function modelCatalog(query) {
  let models = DEFAULT_MODELS;
  let expires = 0;
  let pending;
  return () => {
    if (Date.now() < expires) return Promise.resolve(models);
    return pending ??= Promise.resolve().then(query).catch(() => null).then((found) => {
      models = found ?? DEFAULT_MODELS;
      expires = Date.now() + (found ? 30000 : 5000);
      pending = undefined;
      return models;
    });
  };
}

export async function answerChoice(body, catalogs, fallback) {
  const { backend = fallback, model = DEFAULT_MODEL, effort } = body ?? {};
  if (!BACKENDS.includes(backend)) return { error: 'invalid_backend' };
  if (!modelId(model)) return { error: 'invalid_model' };
  if (effort !== undefined && !EFFORTS.includes(effort)) return { error: 'invalid_effort' };
  if (model !== DEFAULT_MODEL || effort !== undefined) {
    const option = (await catalogs[backend]()).find((m) => m.id === model);
    if (!option) return { error: 'invalid_model' };
    if (effort !== undefined && !option.efforts.includes(effort)) return { error: 'invalid_effort' };
  }
  return { backend, model, effort };
}
