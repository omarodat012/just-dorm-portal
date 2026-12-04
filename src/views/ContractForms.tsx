import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog } from '../components/UI'
import { usePortal } from '../state'
import { newId } from '../lib/newId'
import {
  advanceMonths,
  extensionDate,
  quote,
  recordTerm,
  renew,
  terms,
  todayAmman,
  type BillingData,
  type Contract,
  type Method,
  type Resident,
} from '../lib/contracts'

type ModalProps = { close: () => void; saved: () => void }
function Duration({ value, change }: { value: number; change: (n: number) => void }) {
  const { t } = useTranslation()
  return (
    <label>
      {t('billing.duration')}
      <select value={value} onChange={(e) => change(Number(e.target.value))}>
        {terms.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    </label>
  )
}

export function ManualContract({
  data,
  initial,
  close,
  saved,
}: ModalProps & { data: BillingData; initial: string }) {
  const { t } = useTranslation()
  const [student, setStudent] = useState(initial || data.residents[0]?.id || '')
  const [busy, setBusy] = useState(false)
  const resident = data.residents.find((r) => r.id === student)
  return (
    <Dialog
      title={t('billing.manage')}
      close={() => {
        if (!busy) close()
      }}
      explicitCloseOnly
      className="billing-dialog"
    >
      <label>
        {t('roles.student')}
        <select value={student} disabled={busy} onChange={(e) => setStudent(e.target.value)}>
          {data.residents.map((r) => (
            <option value={r.id} key={r.id}>
              {r.full_name} · {r.unique_dorm_id}
            </option>
          ))}
        </select>
      </label>
      {resident && (
        <TermFields
          key={student}
          resident={resident}
          previous={data.contracts.find((c) => c.student_id === student)}
          saved={saved}
          close={close}
          busy={busy}
          setBusy={setBusy}
        />
      )}
    </Dialog>
  )
}
function TermFields({
  resident,
  previous,
  close,
  saved,
  busy,
  setBusy,
}: ModalProps & { resident: Resident; previous?: Contract; busy: boolean; setBusy: (b: boolean) => void }) {
  const { t } = useTranslation()
  const { profile } = usePortal()
  const [id] = useState(newId)
  const [months, setMonths] = useState(1)
  const [start, setStart] = useState(previous?.contract_start_date ?? todayAmman())
  const [end, setEnd] = useState(
    previous ? extensionDate(previous.contract_end_date, 1) : advanceMonths(start, 1),
  )
  const [due, setDue] = useState(previous ? extensionDate(previous.next_payment_due_date, 1) : end)
  const [amount, setAmount] = useState(previous ? quote(previous, 1).toFixed(2) : '')
  const [error, setError] = useState('')
  function dates(n: number, s: string) {
    if (!s) return
    const e = previous ? extensionDate(previous.contract_end_date, n) : advanceMonths(s, n)
    setEnd(e)
    setDue(previous ? extensionDate(previous.next_payment_due_date, n) : e)
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    if (
      end <= start ||
      due < start ||
      (previous && (end <= previous.contract_end_date || due <= previous.next_payment_due_date))
    ) {
      setError('billing.invalidDates')
      return
    }
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await recordTerm(profile, {
        id,
        resident,
        previous,
        start,
        end,
        due,
        months,
        amount: Number(amount),
        method: fields.get('method') as 'cash' | 'cliq',
        reference: String(fields.get('reference')).trim(),
        notes: String(fields.get('notes')).trim(),
      })
      saved()
    } catch {
      setError('actionError')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit}>
      <Duration
        value={months}
        change={(n) => {
          setMonths(n)
          dates(n, start)
          if (previous) setAmount(quote(previous, n).toFixed(2))
        }}
      />
      <label>
        {t('billing.start')}
        <input
          type="date"
          required
          value={start}
          onChange={(e) => {
            setStart(e.target.value)
            dates(months, e.target.value)
          }}
        />
      </label>
      <div className="field-row">
        <label>
          {t('billing.end')}
          <input type="date" required min={start} value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
        <label>
          {t('billing.due')}
          <input type="date" required min={start} value={due} onChange={(e) => setDue(e.target.value)} />
        </label>
      </div>
      <div className="field-row">
        <label>
          {t('billing.amount')}
          <input
            required
            type="number"
            min=".01"
            max="99999999.99"
            step=".01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        <label>
          {t('billing.method')}
          <select name="method">
            {['cash', 'cliq'].map((m) => (
              <option key={m} value={m}>
                {t('billing.' + m)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="helper">{t('billing.rateHint')}</p>
      <label>
        {t('billing.reference')}
        <input name="reference" dir="auto" maxLength={500} />
      </label>
      <label>
        {t('billing.notes')}
        <textarea name="notes" dir="auto" maxLength={2000} defaultValue={previous?.notes ?? ''} />
      </label>
      {error && (
        <p role="alert" className="error">
          {t(error)}
        </p>
      )}
      <div className="button-row">
        <button type="button" className="text-btn" disabled={busy} onClick={close}>
          {t('cancel')}
        </button>
        <button disabled={busy} className="primary">
          {t('billing.record')}
        </button>
      </div>
    </form>
  )
}

export function RenewContract({
  contract,
  close,
  saved,
  money,
}: ModalProps & { contract: Contract; money: (n: number) => string }) {
  const { t } = useTranslation()
  const { profile } = usePortal()
  const [id] = useState(newId)
  const [months, setMonths] = useState(1)
  const [method, setMethod] = useState<Method>('cash')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const card = method === 'card_online'
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    if (card) {
      const expiry = String(fields.get('expiry'))
        .trim()
        .match(/^(0[1-9]|1[0-2])\/(\d{2})$/)
      const expires = expiry ? '20' + expiry[2] + '-' + expiry[1] : ''
      if (
        !String(fields.get('holder')).trim() ||
        String(fields.get('number')).replace(/[ -]/g, '') !== '4242424242424242' ||
        expires < todayAmman().slice(0, 7) ||
        !/^\d{3}$/.test(String(fields.get('cvc')))
      ) {
        setError('billing.invalidCard')
        return
      }
    }
    setError('')
    setBusy(true)
    try {
      await renew(
        profile,
        contract,
        id,
        months,
        method,
        card ? '' : String(fields.get('reference') ?? '').trim(),
      )
      saved()
    } catch {
      setError('actionError')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      title={t('billing.renew')}
      close={() => {
        if (!busy) close()
      }}
      explicitCloseOnly
      className="billing-dialog"
    >
      <form onSubmit={submit} autoComplete="off">
        <Duration value={months} change={setMonths} />
        <div className="billing-quote">
          <span>{t('billing.renewalAmount')}</span>
          <strong>{money(quote(contract, months))}</strong>
        </div>
        <fieldset>
          <legend>{t('billing.method')}</legend>
          <div className="segmented">
            <button
              type="button"
              aria-pressed={!card}
              onClick={() => {
                setMethod('cash')
                setError('')
              }}
            >
              {t('billing.manual')}
            </button>
            <button
              type="button"
              aria-pressed={card}
              onClick={() => {
                setMethod('card_online')
                setError('')
              }}
            >
              {t('billing.card_online')}
            </button>
          </div>
        </fieldset>
        {card ? (
          <>
            <p className="pill billing-test">{t('billing.test')}</p>
            <p className="helper">{t('billing.cardHint')}</p>
            <label>
              {t('billing.holder')}
              <input name="holder" dir="auto" required maxLength={100} />
            </label>
            <label>
              {t('billing.number')}
              <input
                name="number"
                dir="ltr"
                inputMode="numeric"
                required
                maxLength={19}
                placeholder="4242 4242 4242 4242"
              />
            </label>
            <div className="field-row">
              <label>
                {t('billing.expiry')}
                <input name="expiry" dir="ltr" required maxLength={5} placeholder="MM/YY" />
              </label>
              <label>
                {t('billing.cvc')}
                <input
                  name="cvc"
                  dir="ltr"
                  type="password"
                  inputMode="numeric"
                  required
                  pattern="[0-9]{3}"
                  maxLength={3}
                />
              </label>
            </div>
          </>
        ) : (
          <>
            <p className="helper">{t('billing.manualHint')}</p>
            <label>
              {t('billing.method')}
              <select name="method" value={method} onChange={(e) => setMethod(e.target.value as Method)}>
                {['cash', 'cliq'].map((m) => (
                  <option key={m} value={m}>
                    {t('billing.' + m)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('billing.reference')}
              <input name="reference" dir="auto" maxLength={500} />
            </label>
          </>
        )}
        {error && (
          <p role="alert" className="error">
            {t(error)}
          </p>
        )}
        <div className="button-row">
          <button className="text-btn" type="button" disabled={busy} onClick={close}>
            {t('cancel')}
          </button>
          <button disabled={busy} className="primary">
            {t(card ? 'billing.testPay' : 'billing.send')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
