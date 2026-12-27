import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bankPaymentMatches, currencyCode, formatMinor, mapBankStatus, paymentStatus, registerPayment, toMinor } from './acquiring'

const cfg = { baseUrl: 'https://bank.example/payment/rest', userName: 'u', password: 'p', mode: 'test' as const }

const fakeFetch = (payload: unknown, status = 200) =>
  (async (_url: string | URL | Request, init?: RequestInit) => {
    void init
    return new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch

test('деньги: суммы и валюта', () => {
  assert.equal(toMinor('149,90'), 14990)
  assert.equal(toMinor('149.9'), 14990)
  assert.equal(toMinor(' 1 000,05 '), 100005)
  assert.equal(toMinor(12), 1200)
  assert.equal(toMinor('0'), null)
  assert.equal(toMinor('-5'), null)
  assert.equal(toMinor('abc'), null)
  assert.equal(toMinor('1.234'), null)
  assert.equal(toMinor(null), null)
  assert.equal(toMinor(Number.NaN), null)
  assert.equal(currencyCode('BYN'), 933)
  assert.equal(currencyCode('byn'), 933)
  assert.equal(currencyCode('XXX'), 933)
  assert.equal(formatMinor(14990), '149.90 BYN')
})

test('регистрация платежа: успех и ссылка только на домен банка', async () => {
  const ok = await registerPayment(cfg, { orderNumber: 'ST96-1', amountMinor: 14990, returnUrl: 'https://st96.by/x' }, fakeFetch({ orderId: 'md-1', formUrl: 'https://bank.example/pay/md-1' }))
  assert.deepEqual(ok, { ok: true, mdOrder: 'md-1', formUrl: 'https://bank.example/pay/md-1' })

  const foreign = await registerPayment(cfg, { orderNumber: 'ST96-2', amountMinor: 100, returnUrl: 'https://st96.by/x' }, fakeFetch({ orderId: 'md-2', formUrl: 'http://evil.example/pay' }))
  assert.equal(foreign.ok, false)
  assert.equal(foreign.ok ? '' : foreign.errorCode, 'bad_form_url')

  // Чужой https-хост тоже отклоняется (раньше проходил проверку «любой https»).
  const foreignHttps = await registerPayment(cfg, { orderNumber: 'ST96-2b', amountMinor: 100, returnUrl: 'https://st96.by/x' }, fakeFetch({ orderId: 'md-2b', formUrl: 'https://evil.example/pay' }))
  assert.equal(foreignHttps.ok, false)
  assert.equal(foreignHttps.ok ? '' : foreignHttps.errorCode, 'bad_form_url')
})

test('регистрация платежа: ошибки банка и сети', async () => {
  const declined = await registerPayment(cfg, { orderNumber: 'ST96-3', amountMinor: 100, returnUrl: 'https://st96.by/x' }, fakeFetch({ errorCode: '5', errorMessage: 'Доступ запрещён' }))
  assert.equal(declined.ok, false)
  assert.equal(declined.ok ? '' : declined.errorCode, '5')
  assert.match(declined.ok ? '' : declined.errorMessage, /Доступ запрещён/)

  const broken = (async () => {
    throw new Error('boom')
  }) as unknown as typeof fetch
  const net = await registerPayment(cfg, { orderNumber: 'ST96-4', amountMinor: 100, returnUrl: 'https://st96.by/x' }, broken)
  assert.equal(net.ok, false)
  assert.equal(net.ok ? '' : net.errorCode, 'network')
})

test('статус платежа и маппинг', async () => {
  const st = await paymentStatus(cfg, 'md-1', fakeFetch({ orderStatus: 2, amount: 14990, currency: '933' }))
  assert.equal(st.ok, true)
  assert.equal(st.bankStatus, 2)
  assert.equal(st.amountMinor, 14990)
  assert.equal(mapBankStatus(st.bankStatus), 'paid')

  const err = await paymentStatus(cfg, 'md-1', fakeFetch({ errorCode: '6', errorMessage: 'Заказ не найден' }))
  assert.equal(err.ok, false)
  assert.equal(err.errorCode, '6')

  assert.equal(mapBankStatus(0), 'registered')
  assert.equal(mapBankStatus(null), 'registered')
  assert.equal(mapBankStatus(3), 'failed')
  assert.equal(mapBankStatus(6), 'failed')
  assert.equal(mapBankStatus(4), 'registered')
})

test('сверка суммы и валюты банка с платежом', () => {
  const p = { amount_minor: 14990, currency: 'BYN' }
  assert.equal(bankPaymentMatches(p, { ok: true, amountMinor: 14990, currency: '933' }), true)
  assert.equal(bankPaymentMatches(p, { ok: true, amountMinor: 14990, currency: 'BYN' }), true)
  assert.equal(bankPaymentMatches(p, { ok: true, amountMinor: 14990, currency: null }), true)
  assert.equal(bankPaymentMatches(p, { ok: true, amountMinor: 14991, currency: '933' }), false)
  assert.equal(bankPaymentMatches(p, { ok: true, amountMinor: 14990, currency: '840' }), false)
  assert.equal(bankPaymentMatches(p, { ok: true, amountMinor: 14990, currency: 'USD' }), false)
  assert.equal(bankPaymentMatches(p, { ok: true, amountMinor: null, currency: '933' }), false)
  assert.equal(bankPaymentMatches(p, { ok: false, amountMinor: 14990, currency: '933' }), false)
  assert.equal(bankPaymentMatches({ amount_minor: '14990', currency: 'BYN' }, { ok: true, amountMinor: 14990, currency: '933' }), true)
})