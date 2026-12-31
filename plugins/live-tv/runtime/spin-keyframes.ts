/**
 * Laddsnurrans animation, inlagd EN gång i sidans huvud.
 *
 * Den låg tidigare som ett eget `<style>`-element bredvid varje snurra. En
 * stilmall som läggs till eller tas bort får webbvyn att räkna om stilen för
 * hela sidan (mätt på Mi Boxen 2026-12-31: 70–130 ms för ~670 element), och
 * förhandsvisningens snurra kommer och går vid varje kanal man stannar på.
 */
const SPIN_ID = 'lumio-livetv-spin-keyframes'

export function ensureSpinKeyframes(): void {
  if (typeof document === 'undefined' || document.getElementById(SPIN_ID)) return
  const style = document.createElement('style')
  style.id = SPIN_ID
  style.textContent = '@keyframes lumio-livetv-spin{to{transform:rotate(360deg)}}'
  document.head.appendChild(style)
}

ensureSpinKeyframes()
