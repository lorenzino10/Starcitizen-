// Lettura AI per IMPORTA DA FOTO: la foto del contratto (anche fatta col telefono al monitor) va a
// Claude con la TUA chiave API, che resta solo nel localStorage di questo browser (navcom.ai.key) e
// non entra mai nel repository o nel sito. La risposta e' JSON vincolato a uno schema: niente testo
// libero da interpretare. Il risultato passa poi dallo stesso abbinamento ai luoghi dell'OCR locale.
const SDK = new URL('../../vendor/anthropic-sdk-1.23.0.min.js', import.meta.url).href;
const KEY = 'navcom.ai.key';
export const AI_MODEL = 'claude-opus-5-5';

export const loadKey = (st = globalThis.localStorage) => { try { return st?.getItem(KEY) ?? ''; } catch { return ''; } };
export const saveKey = (k, st = globalThis.localStorage) => { try { if (k) st?.setItem(KEY, k.trim()); else st?.removeItem(KEY); } catch { /* privato */ } };

const str = { anyOf: [{ type: 'string' }, { type: 'null' }] };
const int = { anyOf: [{ type: 'integer' }, { type: 'null' }] };
const obj = (props) => ({ type: 'object', additionalProperties: false, required: Object.keys(props), properties: props });
/** Schema della risposta (structured outputs). */
export const SCHEMA = obj({
  screen: { type: 'string', enum: ['contract', 'contract_list', 'wallet', 'other'] },
  wallet_auec: int,
  contracts: {
    type: 'array',
    items: obj({
      title: str, company: str, reward_auec: int,
      deliveries: { type: 'array', items: obj({ commodity: { type: 'string' }, scu_total: int, scu_delivered: int, destination: { type: 'string' }, destination_detail: str, destination_system: str }) },
      pickups: { type: 'array', items: obj({ commodity: str, location: { type: 'string' }, location_detail: str, location_system: str, scu: int }) },
    }),
  },
});

export const PROMPT = `This is a photo or screenshot of Star Citizen's mobiGlas (the game client may be in Italian or English).
Read it exactly as shown and fill the JSON schema.

- screen: "contract" for one contract's detail page, "contract_list" for a list of offers/accepted contracts, "wallet" for the wallet/balance page, "other" otherwise.
- For each hauling contract visible: title, company ("Proposto Da" / "Contractor"), reward_auec ("Pagamento" / "Reward", digits only: "¤ 958,250" -> 958250).
- deliveries: one entry per "Consegna X/Y SCU di <commodity> a <place> ..." / "Deliver X/Y SCU of <commodity> to <place> ...": scu_delivered = X, scu_total = Y, destination = the place name only (e.g. "Ruin Station"), destination_detail = the rest ("sopra Pyro VI").
- pickups: one entry per "Raccogli <commodity> da <place>" / "Collect <commodity> from <place>", plus any pickup locations listed only in the details text ("Montacarichi presso <place> ..."), without duplicates. location = place name only; location_detail = qualifiers like "al Lagrange L4 di Pyro II"; scu only if a number of SCU is written for that pickup.
- destination_system / location_system: when the game writes a jump hint like "Nyx Gateway (Pyro→Nyx)", put the FIRST system ("Pyro": the gateway is located there). Otherwise null.
- wallet_auec: the balance in aUEC if the wallet balance is visible, else null.
- Keep place and commodity names in the original spelling of the game (English names like "Carbon", "Dudley & Daughters").
- Never guess: if a value is unreadable use null (or leave the list empty). Do not invent pickups or numbers.`;

let clientP = null; let clientKey = null;
async function client(apiKey) {
  if (!clientP || clientKey !== apiKey) {
    clientKey = apiKey;
    clientP = import(SDK).then(({ Anthropic, jsonSchemaOutputFormat }) => ({
      // chiave dell'utente, nel suo browser: e' il caso previsto da dangerouslyAllowBrowser
      api: new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 }),
      Anthropic, format: jsonSchemaOutputFormat(SCHEMA),
    }));
    clientP.catch(() => { clientP = null; });
  }
  return clientP;
}

/** Messaggio d'errore in italiano per i casi tipici. */
function explain(e, Anthropic) {
  if (Anthropic && e instanceof Anthropic.AuthenticationError) return 'chiave API non valida o revocata: controllala in console.anthropic.com';
  if (Anthropic && e instanceof Anthropic.PermissionDeniedError) return 'la chiave non ha accesso a questo modello';
  if (Anthropic && e instanceof Anthropic.RateLimitError) return 'troppe richieste o credito esaurito: riprova fra poco o controlla il credito';
  if (Anthropic && e instanceof Anthropic.BadRequestError) return `richiesta rifiutata: ${e.message}`;
  if (Anthropic && e instanceof Anthropic.APIConnectionError) return 'nessuna connessione con api.anthropic.com';
  return e?.message ?? String(e);
}

/**
 * Legge una foto con Claude.
 * @param img {base64, mediaType} (da prepareImage)
 * @returns risposta conforme a SCHEMA
 */
export async function readWithClaude(img, apiKey) {
  if (!apiKey) throw new Error('manca la chiave API');
  const { api, Anthropic, format } = await client(apiKey);
  let msg;
  try {
    msg = await api.beta.messages.parse({
      model: AI_MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format },
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.base64 } },
        { type: 'text', text: PROMPT },
      ] }],
    });
  } catch (e) { throw new Error(explain(e, Anthropic)); }
  if (msg.stop_reason === 'refusal') throw new Error('la lettura è stata rifiutata per questa immagine');
  if (msg.stop_reason === 'max_tokens') throw new Error('risposta troncata: riprova con una foto sola del contratto');
  if (!msg.parsed_output) throw new Error('risposta non leggibile');
  return { ...msg.parsed_output, usage: msg.usage ?? null };
}
