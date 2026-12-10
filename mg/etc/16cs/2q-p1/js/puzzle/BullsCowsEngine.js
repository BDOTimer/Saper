/* ═══════════════════════════════════════════════════════════════
   ЗАМОК КАЛИБРОВКИ · «БЫКИ И КОРОВЫ»
   Корабль загадал код из неповторяющихся цифр. На каждую вашу
   догадку он отвечает: БЫКИ — цифры на своих местах, КОРОВЫ —
   цифры есть, но стоят не там. Попытки кончились — замок уходит
   в перезагрузку и загадывает НОВЫЙ код (зацепки обновятся сами).
   Зацепки с корабля всегда правдивы: они рождаются из самого кода.
   ═══════════════════════════════════════════════════════════════ */
IKAR.BullsCowsEngine = class BullsCowsEngine {
  constructor(bus) { this.bus = bus; this.configure(IKAR.Config.DIFFICULTIES.pilot); }

  configure(diff) {
    this.diff = diff;
    this.attemptsUsedTotal = 0;
    this.newCode();
  }

  newCode() {
    const digits = [...Array(10).keys()];
    for (let i = digits.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [digits[i], digits[j]] = [digits[j], digits[i]]; }
    this.secret = digits.slice(0, this.diff.digits);
    this.attemptsLeft = this.diff.attempts;
    this.history = [];
    this.state = 'active';           // active | locked | solved
    this.lockTimer = 0;
    const sum = this.secret.reduce((a, b) => a + b, 0);
    const d = this.secret[Math.floor(Math.random() * this.secret.length)];
    this.clues = [
      `Бортовой планшет: «Первая цифра кода — ${this.secret[0] % 2 === 0 ? 'чётная' : 'нечётная'}».`,
      `Табличка реактора: «В коде точно есть цифра ${d}».`,
      `Звёздная карта: «Сумма всех цифр кода = ${sum}».`,
    ];
  }

  /** Проверка догадки. Возвращает вердикт замка или причину отказа. */
  submit(guess) {
    if (this.state !== 'active') return { error: 'ЗАМОК НЕДОСТУПЕН' };
    if (guess.length !== this.diff.digits) return { error: `НУЖНО ${this.diff.digits} ЦИФРЫ` };
    if (new Set(guess).size !== guess.length) return { error: 'ЦИФРЫ НЕ ДОЛЖНЫ ПОВТОРЯТЬСЯ' };
    if (this.history.some(h => h.guess.join('') === guess.join(''))) return { error: 'ЭТА ДОГАДКА УЖЕ ПРОВЕРЕНА' };

    let bulls = 0, cows = 0;
    guess.forEach((g, i) => { if (g === this.secret[i]) bulls++; else if (this.secret.includes(g)) cows++; });
    this.history.unshift({ guess: [...guess], bulls, cows });
    this.attemptsLeft--; this.attemptsUsedTotal++;

    if (bulls === this.diff.digits) { this.state = 'solved'; this.bus.emit('code:solved', { attempts: this.attemptsUsedTotal }); return { bulls, cows, solved: true }; }
    if (this.attemptsLeft <= 0) {
      this.state = 'locked'; this.lockTimer = IKAR.Config.FLIGHT.lockTime;
      this.bus.emit('code:failed'); this.bus.emit('code:lock', this.lockTimer);
      return { bulls, cows, failed: true };
    }
    return { bulls, cows, attemptsLeft: this.attemptsLeft };
  }

  /** Перезагрузка замка тикает даже когда вы отвернулись от пульта. */
  update(dt) {
    if (this.state !== 'locked') return;
    this.lockTimer -= dt;
    if (this.lockTimer <= 0) { this.newCode(); this.bus.emit('code:unlock'); }
  }
};