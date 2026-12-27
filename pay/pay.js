/*
 * Doginal Dogs — single-page crypto checkout engine.
 *
 * Self-custodial: the buyer connects their own wallet and sends the token
 * straight to YOUR address below. No gateway, no account, no middle-man fee.
 *
 * ── SET YOUR RECEIVING ADDRESSES ──────────────────────────────────────────
 * Fill these in with the wallets YOU control. Until an address is set, paying
 * with a token on that network is blocked (so funds can never go nowhere).
 * One EVM address receives on Ethereum, BNB Chain and Polygon.
 */
const RECIPIENTS = {
  evm: "",       // 0x…  (Ethereum / BNB Chain / Polygon)
  solana: "",    // Phantom / Solana address
  dogecoin: "",  // D…    Dogecoin address
  litecoin: "",  // L… or ltc1…  Litecoin address
};

/*
 * ── THE PRICE OF THE THING BEING SOLD ─────────────────────────────────────
 * The checkout works out how much of the chosen token equals this USD price.
 * Set PRICE_USD to null to let the buyer type any amount instead.
 */
const PRICE_USD = 4928;
const ITEM_NAME = "Doginal Dog #10001";

/*
 * ── THE TOKENS YOU ACCEPT ─────────────────────────────────────────────────
 * kind: "utxo" (pay by address + QR), "evm-native", "evm-erc20", "sol-native".
 * cg:   CoinGecko id, used for the live USD price.
 * icon: any image in the site (DOGE.svg etc.) or an emoji fallback.
 * Add or remove rows freely. ERC-20s just need the right contract + decimals.
 */
const EVM_CHAINS = {
  ethereum: { hex: "0x1",  name: "Ethereum",  rpc: "https://ethereum-rpc.publicnode.com",     explorer: "https://etherscan.io/tx/" },
  bsc:      { hex: "0x38", name: "BNB Chain", rpc: "https://bsc-rpc.publicnode.com",          explorer: "https://bscscan.com/tx/" },
  polygon:  { hex: "0x89", name: "Polygon",   rpc: "https://polygon-bor-rpc.publicnode.com",  explorer: "https://polygonscan.com/tx/" },
};
const SOL_RPC = "https://api.mainnet-beta.solana.com";

const TOKENS = [
  // Dogecoin family — paid by address + QR (no standard browser-wallet connector)
  { sym: "DOGE", name: "Dogecoin",  kind: "utxo", cg: "dogecoin", decimals: 8, uri: "dogecoin", recipient: "dogecoin", icon: "/DOGE.svg" },
  { sym: "LTC",  name: "Litecoin",  kind: "utxo", cg: "litecoin", decimals: 8, uri: "litecoin", recipient: "litecoin", icon: "ltc" },

  // Ethereum — connect MetaMask and send (one path covers ETH + every ERC-20)
  { sym: "ETH",  name: "Ethereum",  kind: "evm-native", chain: "ethereum", cg: "ethereum",  decimals: 18, icon: "eth" },
  { sym: "USDT", name: "Tether",    kind: "evm-erc20",  chain: "ethereum", cg: "tether",    decimals: 6,  contract: "0xdAC17F958D2ee523a2206206994597C13D831ec7", icon: "usdt" },
  { sym: "USDC", name: "USD Coin",  kind: "evm-erc20",  chain: "ethereum", cg: "usd-coin",  decimals: 6,  contract: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", icon: "/USD.svg" },
  { sym: "SHIB", name: "Shiba Inu", kind: "evm-erc20",  chain: "ethereum", cg: "shiba-inu", decimals: 18, contract: "0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE", icon: "shib" },
  { sym: "PEPE", name: "Pepe",      kind: "evm-erc20",  chain: "ethereum", cg: "pepe",      decimals: 18, contract: "0x6982508145454Ce325dDbE47a25d4ec3d2311933", icon: "pepe" },

  // BNB Chain
  { sym: "BNB",  name: "BNB",       kind: "evm-native", chain: "bsc", cg: "binancecoin", decimals: 18, icon: "bnb" },

  // Solana — connect Phantom and send
  { sym: "SOL",  name: "Solana",    kind: "sol-native", cg: "solana", decimals: 9, icon: "sol" },
];

/* ── tiny helpers ──────────────────────────────────────────────────────── */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const fmtUsd = (n) => "$" + Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
const short = (a) => (a && a.length > 12 ? a.slice(0, 6) + "…" + a.slice(-4) : a || "—");
const emoji = { ltc: "Ł", eth: "Ξ", usdt: "₮", shib: "🐕", pepe: "🐸", bnb: "🅑", sol: "◎" };

// Decimal string -> base-unit BigInt (e.g. "1.5", 18 -> 1500000000000000000n)
function toBaseUnits(decimalStr, decimals) {
  const s = String(decimalStr).trim();
  if (!/^\d*\.?\d*$/.test(s) || s === "" || s === ".") throw new Error("Enter a valid number");
  let [whole, frac = ""] = s.split(".");
  frac = frac.slice(0, decimals).padEnd(decimals, "0");
  const combined = (whole || "0") + frac;
  return BigInt(combined.replace(/^0+(?=\d)/, ""));
}
const toHex = (big) => "0x" + big.toString(16);
const pad32 = (hexNoPrefix) => hexNoPrefix.replace(/^0x/, "").toLowerCase().padStart(64, "0");

/* ── state ─────────────────────────────────────────────────────────────── */
let selected = TOKENS[0];
let prices = {};              // cg id -> usd
let inputMode = "usd";        // "usd" | "token"
let evm = { addr: null };     // connected EVM account
let sol = { addr: null };     // connected Solana account

/* ── dom refs ──────────────────────────────────────────────────────────── */
const el = {
  connect: $("[data-connect]"), connectLabel: $("[data-connect-label]"),
  tokenOpen: $("[data-token-open]"), tokenIco: $("[data-token-ico]"),
  tokenName: $("[data-token-name]"), tokenSub: $("[data-token-sub]"), tokenBal: $("[data-token-bal]"),
  amount: $("[data-amount]"), amountPrefix: $("[data-amount-prefix]"),
  converted: $("[data-converted]"), rate: $("[data-rate]"), max: $("[data-max]"),
  notice: $("[data-notice]"), error: $("[data-error]"), hint: $("[data-hint]"),
  pay: $("[data-pay]"),
  dNetwork: $("[data-d-network]"), dAmount: $("[data-d-amount]"), dAddress: $("[data-d-address]"), dWallet: $("[data-d-wallet]"),
  priceUsd: $("[data-price-usd]"), itemName: $("[data-item-name]"), recipientShort: $("[data-recipient-short]"),
  picker: $("[data-picker]"), pickerList: $("[data-token-list]"),
  qr: $("[data-qr]"), qrCanvas: $("[data-qr-canvas]"), qrTitle: $("[data-qr-title]"),
  qrAmount: $("[data-qr-amount]"), qrAddress: $("[data-qr-address]"), qrOpen: $("[data-qr-open]"),
};

/* ── icons ─────────────────────────────────────────────────────────────── */
function setIcon(imgEl, token) {
  if (token.icon && token.icon.startsWith("/")) {
    imgEl.src = token.icon; imgEl.style.display = "";
    imgEl.replaceWith(imgEl); // keep as img
    imgEl.onerror = () => makeEmojiIcon(imgEl, token);
  } else {
    makeEmojiIcon(imgEl, token);
  }
}
function makeEmojiIcon(imgEl, token) {
  const ch = emoji[token.icon] || token.sym[0];
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32'><rect width='32' height='32' rx='16' fill='%23f8e49e'/><text x='16' y='22' font-size='16' font-weight='700' text-anchor='middle' fill='%23000'>${ch}</text></svg>`;
  imgEl.src = "data:image/svg+xml," + encodeURIComponent(svg).replace(/%2523/g, "%23");
}

/* ── prices ────────────────────────────────────────────────────────────── */
async function loadPrices() {
  const ids = [...new Set(TOKENS.map((t) => t.cg))].join(",");
  const FALLBACK = { dogecoin: 0.0493, litecoin: 95, ethereum: 3400, tether: 1, "usd-coin": 1, "shiba-inu": 0.000018, pepe: 0.0000095, binancecoin: 620, solana: 180 };
  try {
    const r = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd`, { cache: "no-store" });
    if (!r.ok) throw new Error("price http " + r.status);
    const data = await r.json();
    prices = {};
    for (const id of new Set(TOKENS.map((t) => t.cg))) prices[id] = (data[id] && data[id].usd) || FALLBACK[id];
  } catch (e) {
    prices = FALLBACK;
    showNotice("Live prices unavailable — using approximate rates.");
  }
  render();
}
const priceOf = (t) => prices[t.cg] || 0;

/* ── rendering ─────────────────────────────────────────────────────────── */
function networkLabel(t) {
  if (t.kind === "utxo") return t.name + " network";
  if (t.kind === "sol-native") return "Solana network";
  return EVM_CHAINS[t.chain].name;
}
function recipientFor(t) {
  if (t.kind === "utxo") return RECIPIENTS[t.recipient];
  if (t.kind === "sol-native") return RECIPIENTS.solana;
  return RECIPIENTS.evm;
}

function selectToken(t) {
  selected = t;
  setIcon(el.tokenIco, t);
  el.tokenName.textContent = t.name;
  el.tokenSub.textContent = `${t.sym} · ${networkLabel(t)}`;
  el.dNetwork.textContent = networkLabel(t);
  const rcp = recipientFor(t);
  el.dAddress.textContent = rcp ? short(rcp) : "⚠ set in pay.js";
  el.recipientShort.textContent = rcp ? short(rcp) : "—";
  // amount prefix + rate line
  el.amountPrefix.textContent = inputMode === "usd" ? "$" : "";
  updateBalanceLabel();
  render();
}

function currentConnectedAddr(t) {
  if (t.kind === "sol-native") return sol.addr;
  if (t.kind === "evm-native" || t.kind === "evm-erc20") return evm.addr;
  return null; // utxo
}

function updateBalanceLabel() {
  const addr = currentConnectedAddr(selected);
  el.dWallet.textContent = addr ? short(addr) : (selected.kind === "utxo" ? "Not required" : "Not connected");
  el.tokenBal.hidden = true; // refreshed async by loadBalance()
}

// From the amount box, compute { token: "1.23", usd: 60.4 }
function amounts() {
  const raw = (el.amount.value || "").trim();
  const p = priceOf(selected);
  if (!raw || p <= 0) return { token: 0, usd: 0 };
  const n = Number(raw);
  if (!isFinite(n) || n < 0) return { token: 0, usd: 0 };
  return inputMode === "usd" ? { token: n / p, usd: n } : { token: n, usd: n * p };
}

function render() {
  const p = priceOf(selected);
  el.rate.textContent = p ? `1 ${selected.sym} ≈ ${fmtUsd(p)}` : "";
  const { token, usd } = amounts();
  const tokStr = token ? token.toLocaleString("en-US", { maximumFractionDigits: 8 }) : "0";
  el.converted.textContent = inputMode === "usd" ? `≈ ${tokStr} ${selected.sym}` : `≈ ${fmtUsd(usd)}`;
  el.dAmount.textContent = token ? `${tokStr} ${selected.sym}` : "—";
  // pay button label
  const addr = currentConnectedAddr(selected);
  if (selected.kind === "utxo") el.pay.textContent = `Pay ${selected.sym}`;
  else if (!addr) el.pay.textContent = "Connect wallet & pay";
  else el.pay.textContent = `Pay ${tokStr !== "0" ? tokStr + " " : ""}${selected.sym}`;
}

/* order summary (static price of the item) */
function fillOrder() {
  el.itemName.textContent = ITEM_NAME;
  el.priceUsd.textContent = PRICE_USD != null ? fmtUsd(PRICE_USD) : "Any amount";
  if (PRICE_USD != null) {
    // preseed the amount with the item price in USD
    el.amount.value = String(PRICE_USD);
  }
}

/* ── messages ──────────────────────────────────────────────────────────── */
function showError(msg) { el.error.textContent = msg; el.error.hidden = !msg; }
function showNotice(msg) { el.notice.textContent = msg; el.notice.hidden = !msg; }
function clearMsgs() { showError(""); showNotice(""); }

/* ── token picker dialog ───────────────────────────────────────────────── */
function buildPicker() {
  el.pickerList.innerHTML = "";
  for (const t of TOKENS) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "tok-row";
    row.setAttribute("aria-selected", t === selected ? "true" : "false");
    const img = document.createElement("img");
    img.className = "coin-ico"; img.alt = "";
    setIcon(img, t);
    const label = document.createElement("span");
    label.className = "flex-1 text-left";
    label.innerHTML = `<span class="block font-semibold">${t.name}</span><span class="block text-white/50 text-sm">${t.sym} · ${networkLabel(t)}</span>`;
    const bal = document.createElement("span");
    bal.className = "chip"; bal.dataset.balFor = t.sym; bal.hidden = true;
    row.append(img, label, bal);
    row.addEventListener("click", () => { selectToken(t); el.picker.close(); clearMsgs(); refreshSelectedBalance(); });
    el.pickerList.appendChild(row);
  }
}

/* ── wallet connect ────────────────────────────────────────────────────── */
async function connectEvm() {
  if (!window.ethereum) throw new Error("No EVM wallet found. Install MetaMask to pay with ETH or ERC-20 tokens.");
  const accs = await window.ethereum.request({ method: "eth_requestAccounts" });
  evm.addr = accs[0];
  window.ethereum.on?.("accountsChanged", (a) => { evm.addr = a[0] || null; updateBalanceLabel(); refreshSelectedBalance(); render(); });
  return evm.addr;
}
async function connectSolana() {
  const prov = window.solana;
  if (!prov || !prov.isPhantom) throw new Error("No Solana wallet found. Install Phantom to pay with SOL.");
  const res = await prov.connect();
  sol.addr = res.publicKey.toString();
  return sol.addr;
}
async function ensureConnected(t) {
  if (t.kind === "sol-native") return sol.addr || (await connectSolana());
  if (t.kind === "evm-native" || t.kind === "evm-erc20") return evm.addr || (await connectEvm());
  return null;
}

/* header connect button — connects whatever the selected token needs */
async function onHeaderConnect() {
  clearMsgs();
  try {
    if (selected.kind === "utxo") { showNotice(`${selected.name} is paid by address/QR — no wallet connection needed.`); return; }
    const addr = await ensureConnected(selected);
    el.connectLabel.textContent = short(addr);
    updateBalanceLabel(); render(); refreshSelectedBalance();
  } catch (e) { showError(e.message || String(e)); }
}

/* ── balances ──────────────────────────────────────────────────────────── */
async function evmCall(chain, to, data) {
  const r = await fetch(EVM_CHAINS[chain].rpc, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to, data }, "latest"] }),
  });
  const j = await r.json();
  return j.result;
}
async function evmBalance(t, addr) {
  if (t.kind === "evm-native") {
    const r = await fetch(EVM_CHAINS[t.chain].rpc, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getBalance", params: [addr, "latest"] }),
    });
    const j = await r.json();
    return j.result ? Number(BigInt(j.result)) / 10 ** t.decimals : 0;
  }
  // ERC-20 balanceOf(address)
  const data = "0x70a08231" + pad32(addr);
  const res = await evmCall(t.chain, t.contract, data);
  return res && res !== "0x" ? Number(BigInt(res)) / 10 ** t.decimals : 0;
}
async function solBalance(addr) {
  const r = await fetch(SOL_RPC, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getBalance", params: [addr] }),
  });
  const j = await r.json();
  return j.result ? j.result.value / 1e9 : 0;
}
async function refreshSelectedBalance() {
  const t = selected, addr = currentConnectedAddr(t);
  if (!addr) { el.tokenBal.hidden = true; return; }
  try {
    const b = t.kind === "sol-native" ? await solBalance(addr) : await evmBalance(t, addr);
    el.tokenBal.hidden = false;
    el.tokenBal.textContent = `${b.toLocaleString("en-US", { maximumFractionDigits: 6 })} ${t.sym}`;
    el._bal = b;
    el.max.hidden = false;
  } catch { el.tokenBal.hidden = true; el.max.hidden = true; }
}

/* ── sending ───────────────────────────────────────────────────────────── */
async function payEvm(t) {
  const addr = await ensureConnected(t);
  el.connectLabel.textContent = short(addr);
  // make sure wallet is on the right chain
  try {
    await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: EVM_CHAINS[t.chain].hex }] });
  } catch (e) { if (e.code !== 4902) { /* 4902 = chain not added; let the send fail with a clear message */ } }

  const { token } = amounts();
  if (!token) throw new Error("Enter an amount first.");
  const units = toBaseUnits(token.toFixed(t.decimals), t.decimals);
  const to = recipientFor(t);
  if (!to) throw new Error(`Set your ${EVM_CHAINS[t.chain].name} (EVM) receiving address in pay.js.`);

  let tx;
  if (t.kind === "evm-native") {
    tx = { from: addr, to, value: toHex(units) };
  } else {
    const data = "0xa9059cbb" + pad32(to) + pad32(toHex(units));
    tx = { from: addr, to: t.contract, value: "0x0", data };
  }
  const hash = await window.ethereum.request({ method: "eth_sendTransaction", params: [tx] });
  return { hash, explorer: EVM_CHAINS[t.chain].explorer + hash };
}

async function paySolana(t) {
  const addr = await ensureConnected(t);
  el.connectLabel.textContent = short(addr);
  const { token } = amounts();
  if (!token) throw new Error("Enter an amount first.");
  const to = RECIPIENTS.solana;
  if (!to) throw new Error("Set your Solana receiving address in pay.js.");

  const web3 = await import("https://esm.sh/@solana/web3.js@1.95.3");
  const conn = new web3.Connection(SOL_RPC, "confirmed");
  const fromPk = new web3.PublicKey(addr);
  const toPk = new web3.PublicKey(to);
  const lamports = Number(toBaseUnits(token.toFixed(9), 9));
  const { blockhash } = await conn.getLatestBlockhash();
  const txn = new web3.Transaction({ recentBlockhash: blockhash, feePayer: fromPk })
    .add(web3.SystemProgram.transfer({ fromPubkey: fromPk, toPubkey: toPk, lamports }));
  const { signature } = await window.solana.signAndSendTransaction(txn);
  return { hash: signature, explorer: "https://solscan.io/tx/" + signature };
}

async function payUtxo(t) {
  const to = recipientFor(t);
  if (!to) throw new Error(`Set your ${t.name} receiving address in pay.js.`);
  const { token } = amounts();
  if (!token) throw new Error("Enter an amount first.");
  const amountStr = token.toFixed(8).replace(/0+$/, "").replace(/\.$/, "");
  const uri = `${t.uri}:${to}?amount=${amountStr}`;
  openQr(t, to, amountStr, uri);
}

/* ── QR dialog ─────────────────────────────────────────────────────────── */
async function openQr(t, to, amountStr, uri) {
  el.qrTitle.textContent = `Send ${t.name}`;
  el.qrAmount.textContent = `${amountStr} ${t.sym}`;
  el.qrAddress.textContent = to;
  el.qrOpen.href = uri;
  // draw QR (lazy-load a tiny encoder; degrade gracefully if offline)
  const ctx = el.qrCanvas.getContext("2d");
  ctx.clearRect(0, 0, el.qrCanvas.width, el.qrCanvas.height);
  try {
    const QR = (await import("https://esm.sh/qrcode@1.5.4")).default;
    await QR.toCanvas(el.qrCanvas, uri, { width: 176, margin: 1, color: { dark: "#000000", light: "#ffffff" } });
  } catch {
    ctx.fillStyle = "#555"; ctx.font = "12px sans-serif"; ctx.textAlign = "center";
    ctx.fillText("Scan unavailable —", 88, 84); ctx.fillText("copy the address.", 88, 102);
  }
  el.qr.showModal();
}

/* ── pay click ─────────────────────────────────────────────────────────── */
async function onPay() {
  clearMsgs();
  el.pay.disabled = true;
  const label = el.pay.textContent;
  el.pay.innerHTML = '<span class="spin"></span> Working…';
  try {
    let out;
    if (selected.kind === "utxo") { await payUtxo(selected); }
    else if (selected.kind === "sol-native") { out = await paySolana(selected); }
    else { out = await payEvm(selected); }
    if (out) {
      showNotice(`Payment sent. Transaction: ${short(out.hash)}.`);
      el.hint.innerHTML = `<a href="${out.explorer}" target="_blank" rel="noopener" style="color:#f8e49e">View on explorer ↗</a>`;
    }
  } catch (e) {
    const m = e && (e.message || e.reason || String(e));
    showError(/User rejected|denied|4001/i.test(m) ? "Payment cancelled in your wallet." : m);
  } finally {
    el.pay.disabled = false; el.pay.textContent = label; render();
  }
}

/* ── wire up ───────────────────────────────────────────────────────────── */
function copy(text) { navigator.clipboard?.writeText(text); }

function init() {
  fillOrder();
  selectToken(TOKENS[0]);
  buildPicker();
  loadPrices();

  el.amount.addEventListener("input", () => { clearMsgs(); render(); });
  el.tokenOpen.addEventListener("click", () => el.picker.showModal());
  $("[data-picker-close]").addEventListener("click", () => el.picker.close());
  el.picker.addEventListener("click", (e) => { if (e.target === el.picker) el.picker.close(); });

  $$("[data-mode]").forEach((b) => b.addEventListener("click", () => {
    if (b.dataset.mode === inputMode) return;
    // convert the current value FIRST (reads the old mode), then switch
    const { token, usd } = amounts();
    inputMode = b.dataset.mode;
    $$("[data-mode]").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
    el.amount.value = inputMode === "usd" ? (usd ? String(+usd.toFixed(2)) : "") : (token ? String(+token.toFixed(8)) : "");
    el.amountPrefix.textContent = inputMode === "usd" ? "$" : "";
    render();
  }));

  el.max.addEventListener("click", () => {
    if (el._bal == null) return;
    inputMode = "token";
    $$("[data-mode]").forEach((x) => x.setAttribute("aria-pressed", x.dataset.mode === "token" ? "true" : "false"));
    el.amountPrefix.textContent = "";
    el.amount.value = String(+el._bal.toFixed(8));
    render();
  });

  el.connect.addEventListener("click", onHeaderConnect);
  el.pay.addEventListener("click", onPay);

  // QR dialog controls
  $("[data-qr-close]").addEventListener("click", () => el.qr.close());
  el.qr.addEventListener("click", (e) => { if (e.target === el.qr) el.qr.close(); });
  $$("[data-copy]").forEach((b) => b.addEventListener("click", () => {
    copy(b.dataset.copy === "amount" ? el.qrAmount.textContent.split(" ")[0] : el.qrAddress.textContent);
    const t = b.textContent; b.textContent = "Copied"; setTimeout(() => (b.textContent = t), 1200);
  }));

  // if a wallet is already authorised, reflect it
  if (window.ethereum?.selectedAddress) { evm.addr = window.ethereum.selectedAddress; el.connectLabel.textContent = short(evm.addr); }
}

init();
