# Crypto checkout — research & how this page works

**Goal:** one page where a buyer connects a wallet, picks a token they hold,
types an amount (auto-converted to/from USD), and sends it straight to you.

## The key finding

There is **no single library** that cleanly does "connect wallet + send" across
Dogecoin, Ethereum and Solana — they are three unrelated worlds. The *easiest*
path is to use the native, zero-dependency method each world already gives you,
and group the coins by that method. That is exactly what `pay.js` does.

| Family | Coins it covers | How you send | Needs |
|---|---|---|---|
| **EVM** (the workhorse) | ETH, **and every ERC-20**: USDT, USDC, SHIB, PEPE… + BNB/Polygon natives | `window.ethereum` injected by MetaMask. Native = `eth_sendTransaction`; token = same call with `data = transfer(to,amount)` | nothing — plain browser JS |
| **Solana** | SOL (SPL tokens like USDC/BONK are a small add-on) | `window.solana` (Phantom) + `@solana/web3.js` (loaded from CDN on demand) | one CDN import |
| **UTXO** (Dogecoin-like) | DOGE, LTC, BCH… | **address + exact amount + QR** (`dogecoin:ADDR?amount=X`). No reliable browser-wallet standard exists across Doge wallets | nothing |

### Why DOGE is the odd one out
Ethereum and Solana have mature, standard in-browser wallet APIs. Dogecoin and
other UTXO chains do **not** — MyDoge/DPAL inject their own non-standard objects
and there's no common "connect & send" interface. The universally-reliable method
is to show the address, the exact amount and a QR / `dogecoin:` deep link, which
every wallet understands. (Your `doge-pay-direct-backup` project already does the
server-side verification side of this, if you want confirmations.)

### Why EVM is where to spend your effort
One code path (`window.ethereum`) covers ETH **and** the entire ERC-20 universe —
that's most "doge-like" meme coins (SHIB, PEPE, FLOKI) **and** the major
stablecoins (USDT, USDC) **and**, by switching chain, BNB and Polygon. No build
step, no library. Adding a new token = one row with its contract + decimals.

## What's built here

- `index.html` — the page, reusing the marketplace's own CSS, font, logo and colours.
- `pay.js` — the engine: token list, live CoinGecko prices, USD↔token auto-calc,
  wallet connect, balance reads, and send for each family.

## To go live — edit the top of `pay.js`

1. **`RECIPIENTS`** — put in the wallets *you* control (EVM, Solana, Dogecoin,
   Litecoin). Until an address is set, paying on that network is blocked, so funds
   can never go to nowhere.
2. **`PRICE_USD` / `ITEM_NAME`** — the price of the thing you're selling (or set
   `PRICE_USD = null` to let the buyer type any amount).
3. **`TOKENS`** — add/remove coins. ERC-20s just need `contract` + `decimals`.

## Honest limits (self-custodial, no backend)

- The page sends the payment; it does **not** by itself confirm it landed. For
  "mark as paid after N confirmations", pair it with a watcher (your
  `doge-pay-direct-backup/src` already has this pattern for DOGE; EVM/Solana can
  poll the tx hash the page returns).
- SPL tokens (USDC-on-Solana, BONK) need associated-token-account handling; only
  native SOL is wired up here. ERC-20 on EVM is fully wired.
- A production build would typically add **Reown AppKit (WalletConnect)** so phone
  wallets can connect by QR too — a drop-in upgrade for the EVM/Solana paths.

## Sources
- Reown AppKit + wagmi send-transaction recipe — https://docs.reown.com/appkit/recipes/wagmi-send-transaction
- Solana wallet-adapter / web3.js transfer — https://solana.com/developers/docs/frontend/nextjs-solana
- Solana send-transaction recipe — https://docs.reown.com/appkit/recipes/solana-send-transaction
- MyDoge wallet (mobile-first; no stable extension dApp API) — https://intercom.help/mydoge/en/articles/13134968-frequently-asked-questions-new-mydoge-wallet
