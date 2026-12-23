import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Coins, Medal, Play, Sparkles, Trophy } from 'lucide-react';
import { formatCashValue, formatMedalDrawPrize, type MedalDrawEntry } from '../journey/coinRewards';
import { COIN_LOTTERY_NAME, COINS_PER_LANDMARK_MEDAL, MEDAL_LOTTERY_DRAW_COST, MEDAL_LOTTERY_PAYOUT_TEXT, MEDAL_LOTTERY_POOL_CENTS, MEDAL_LOTTERY_POOL_SIZE, MEDAL_LOTTERY_PRIZES, type LandmarkMedal } from '../journey/medalLottery';
import Modal from './journey/Modal';
import MedalLotterySubpage from './MedalLotterySubpage';
import styles from './MedalLotteryView.module.css';

interface MedalLotteryViewProps {
  backLabel: string;
  balance: number;
  wins: readonly MedalDrawEntry[];
  stock: readonly number[];
  availableMedals: readonly LandmarkMedal[];
  exchangedMedals: readonly LandmarkMedal[];
  onExchange: (ids: readonly string[]) => Promise<number>;
  onBack: () => void;
  onGoRun: () => void;
  renderEarnings: (onBack: () => void) => ReactNode;
  onDraw: () => Promise<{ success: false; message: string } | { success: true; amount: string; prizeIndex: number }>;
}

const eventNumber = 16;
const imageBase = import.meta.env.BASE_URL + 'images/welfare/';
const oddsFormat = new Intl.NumberFormat('zh-CN', { style: 'percent', minimumFractionDigits: 3, maximumFractionDigits: 3 });
const poolSize = MEDAL_LOTTERY_POOL_SIZE.toLocaleString('zh-CN');
const medalValue = COINS_PER_LANDMARK_MEDAL.toLocaleString('zh-CN');
const drawCost = MEDAL_LOTTERY_DRAW_COST.toLocaleString('zh-CN');

const stepItems = [
  { description: '跑完路线，获得景点勋章', action: '去跑步' },
  { description: `每枚勋章可兑换 ${medalValue} 金币`, action: '兑换金币' },
  { description: `消耗 ${drawCost} 金币抽一次现金红包`, action: '去抽奖', primary: true },
  { description: '前往「我的钱包」提现', action: '去提现' },
];

const infoPanels = {
  rules: {
    title: '活动规则',
  },
  history: {
    title: '往期奖励公示',
    body: '暂无往期奖励公示。',
  },
  odds: {
    title: '中奖概率',
    body: '各档中奖概率按当前奖池的剩余份数计算。',
  },
};

type InfoPanel = keyof typeof infoPanels;

function LotteryRules() {
  return (
    <div className={styles.rules} role="region" aria-label="规则详情" tabIndex={0}>
      <section>
        <h3>一、参与方式</h3>
        <p>活动期间，金币余额充足且奖池还有剩余红包时，可前往「幸运大转盘」参与抽奖。</p>
      </section>
      <section>
        <h3>二、获取景点勋章</h3>
        <p>跑完路线可获得对应的景点勋章。每个主要景点对应 1 枚勋章，每条路线通常有 2–3 枚，具体以路线内容为准。</p>
      </section>
      <section>
        <h3>三、兑换金币与抽奖</h3>
        <p>在「福利」进入「金币抽奖」，点击「兑换金币」并选择勋章。每枚勋章可兑换 {medalValue} 金币，支持批量兑换。兑换所得计入金币余额。</p>
        <p>在「幸运大转盘」消耗 {drawCost} 金币可抽一次现金红包，{MEDAL_LOTTERY_PAYOUT_TEXT}。兑换和扣费记录可在「金币明细」查看。</p>
      </section>
      <section>
        <h3>四、奖池与有效期</h3>
        <p>每天北京时间 0 点补满 {poolSize} 份现金红包，共 {formatCashValue(MEDAL_LOTTERY_POOL_CENTS)}。每抽一次，按各档剩余份数重新计算中奖概率。抽完后次日可继续。</p>
        <p>未兑换的勋章和未使用的金币继续保留。</p>
      </section>
      <section>
        <h3>五、通用条款</h3>
        <p>参与者应遵守平台规则及活动约定。对作弊获取勋章、金币或恶意刷奖等行为，主办方可取消参与及获奖资格，并收回相关奖励。</p>
        <p>中奖记录可在「我的奖品」查看。提取现金奖励时，请前往「我的钱包」申请提现，并核对提现信息。</p>
      </section>
    </div>
  );
}

export default function MedalLotteryView({
  backLabel, balance, wins, stock, availableMedals, exchangedMedals, onExchange, onBack, onGoRun, onDraw, renderEarnings,
}: MedalLotteryViewProps) {
  const [toast, setToast] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const [info, setInfo] = useState<InfoPanel | null>(null);
  const [subpage, setSubpage] = useState<'exchange' | 'wheel' | 'earnings' | null>(null);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const toastTimer = useRef<number | undefined>(undefined);
  const spinTimer = useRef<number | undefined>(undefined);
  const drawInProgress = useRef(false);
  const headingId = useId();
  const heading = (section: string) => headingId + '-' + section;
  const remainingPool = stock.reduce((total, count) => total + count, 0);

  useEffect(() => () => {
    window.clearTimeout(toastTimer.current);
    window.clearTimeout(spinTimer.current);
  }, []);

  const showToast = (message: string) => {
    window.clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = window.setTimeout(() => setToast(''), 2200);
  };

  const handleDraw = async () => {
    if (drawInProgress.current || !remainingPool || balance < MEDAL_LOTTERY_DRAW_COST) return;
    drawInProgress.current = true;
    setSpinning(true);
    const response = await onDraw().catch(() => ({ success: false as const, message: '暂时无法抽奖，请重试' }));
    if (response.success === false) {
      showToast(response.message);
      drawInProgress.current = false;
      setSpinning(false);
      return;
    }
    const { amount, prizeIndex } = response;
    setRotation(angle => (Math.floor(angle / 360) + 5) * 360 + (360 - prizeIndex * 60) % 360);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    spinTimer.current = window.setTimeout(() => {
      spinTimer.current = undefined;
      drawInProgress.current = false;
      setSpinning(false);
      setResult(amount);
    }, reducedMotion ? 0 : 2400);
  };

  const stepActions = [
    onGoRun,
    () => setSubpage('exchange'),
    () => setSubpage('wheel'),
    () => setSubpage('earnings'),
  ];

  const infoLink = (panel: InfoPanel) => (
    <button type="button" className={styles.sectionLink} onClick={() => setInfo(panel)} aria-haspopup="dialog">
      {infoPanels[panel].title}<ChevronRight size={16} aria-hidden="true" />
    </button>
  );

  return (
    <div className={styles.page}>
      <div className={styles.screen} hidden={subpage !== null} inert={result !== null || info !== null}>
        <header className={styles.nav}>
          <button type="button" className={styles.iconButton} onClick={onBack} aria-label={backLabel}>
            <ChevronLeft size={26} aria-hidden="true" />
          </button>
          <h1>{COIN_LOTTERY_NAME}</h1>
        </header>

        <main className={styles.scroll} id={subpage === null ? 'main-content' : undefined}>
          <div className={styles.hero} aria-hidden="true">
            <img src={imageBase + 'medal-lottery-wheel.webp'} alt="" width="1200" height="676" fetchPriority="high" />
          </div>

          <div className={styles.content}>
            <section className={styles.panel} aria-labelledby={heading('event')}>
              <div className={styles.sectionHeading}>
                <h2 id={heading('event')}>第{eventNumber}期{COIN_LOTTERY_NAME}</h2>
                {infoLink('rules')}
              </div>
              <div className={styles.eventBanner}>
                <p className={styles.payoutRange}>{MEDAL_LOTTERY_PAYOUT_TEXT}</p>
                <dl className={styles.eventRates}>
                  <div>
                    <dt><Medal size={15} aria-hidden="true" />每枚勋章可兑</dt>
                    <dd><strong>{medalValue}</strong> 金币</dd>
                  </div>
                  <div>
                    <dt><Coins size={15} aria-hidden="true" />每次抽奖消耗</dt>
                    <dd><strong>{drawCost}</strong> 金币</dd>
                  </div>
                </dl>
                <div className={styles.eventMetrics}>
                  <span>报名人数 <strong>1,237</strong></span>
                  <span>金币余额 <strong>{balance.toLocaleString('zh-CN')}</strong></span>
                </div>

                <div className={styles.schedule}>
                  <div className={styles.scheduleTicket}>
                    <h3>本期活动 <small>（抽完截止）</small></h3>
                    <div className={styles.scheduleBody}>
                      <p>开始 <time dateTime="2025-09-01">2025/09/01</time></p>
                      <p>结束 <time dateTime="2025-09-30">2025/09/30</time></p>
                    </div>
                  </div>
                  <div className={styles.scheduleTicket}>
                    <h3>下期时间</h3>
                    <div className={styles.scheduleBody}>
                      <p>本期结束后的</p>
                      <p>1–3 个工作日</p>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <section className={styles.panel} aria-labelledby={heading('steps')}>
              <div className={styles.sectionHeading}><h2 id={heading('steps')}>参与步骤</h2></div>
              <ol className={styles.steps}>
                {stepItems.map(({ description, action, primary }, index) => (
                  <li key={action}>
                    <span className={styles.stepNumber} aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                    <div className={styles.stepBody}>
                      <p>{description}</p>
                      <button type="button" className={primary ? styles.primary : styles.secondary} onClick={stepActions[index]}>{action}</button>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            <section className={styles.panel} aria-labelledby={heading('participation')}>
              <div className={styles.sectionHeading}><h2 id={heading('participation')}>参与规则</h2></div>
              <ol className={styles.ruleCards}>
                <li>
                  <div className={styles.ruleArt}>
                    <span>第1步</span>
                    <Medal size={54} strokeWidth={1.2} aria-hidden="true" />
                  </div>
                  <p>完成路线<br />获得景点勋章</p>
                </li>
                <li className={styles.ruleConnector} aria-hidden="true"><Play size={15} fill="currentColor" /></li>
                <li>
                  <div className={styles.ruleArt}>
                    <span>第2步</span>
                    <img src={imageBase + 'coin-purse-vermilion.webp'} width="544" height="363" loading="lazy" alt="" />
                  </div>
                  <p>勋章兑换金币<br />金币抽现金红包</p>
                </li>
              </ol>
            </section>

            <section className={styles.panel} aria-labelledby={heading('pool')}>
              <div className={styles.sectionHeading}>
                <h2 id={heading('pool')}>今日奖池</h2>
                {infoLink('history')}
              </div>
              <div className={styles.poolBody}>
                <div>
                  <p>共 <strong>{poolSize}</strong> 份红包</p>
                  <p className={styles.remaining}>剩余 <strong>{remainingPool.toLocaleString('zh-CN')}</strong> 份</p>
                </div>
                <div className={styles.poolArt} aria-hidden="true">
                  <Sparkles size={20} />
                  <div className={styles.poolPacket}><span>¥</span></div>
                </div>
              </div>
              <progress className={styles.poolProgress} aria-label="剩余红包份数" value={remainingPool} max={MEDAL_LOTTERY_POOL_SIZE} />
            </section>

            <section className={styles.panel} aria-labelledby={heading('prizes')}>
              <div className={styles.sectionHeading}>
                <h2 id={heading('prizes')}>今日奖励</h2>
                {infoLink('odds')}
              </div>
              <ul className={styles.prizes}>
                {MEDAL_LOTTERY_PRIZES.map(({ level, amount, unit, count }) => (
                  <li key={level}>
                    <div className={styles.prizePacket}>
                      <div className={styles.prizeTicket}>
                        <span>现金红包</span>
                        <strong>{amount}<small>{unit}</small></strong>
                      </div>
                      <h3>{level}</h3>
                    </div>
                    <p>（{count.toLocaleString('zh-CN')} 份）</p>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </main>
      </div>

      {subpage === 'earnings' && renderEarnings(() => setSubpage(null))}

      {(subpage === 'exchange' || subpage === 'wheel') && (
        <MedalLotterySubpage
          kind={subpage}
          balance={balance}
          availableMedals={availableMedals}
          exchangedMedals={exchangedMedals}
          onExchange={onExchange}
          onGetCoins={() => setSubpage('exchange')}
          totalPool={MEDAL_LOTTERY_POOL_SIZE}
          remainingPool={remainingPool}
          rewards={MEDAL_LOTTERY_PRIZES}
          rules={<LotteryRules />}
          wins={wins.map(formatMedalDrawPrize)}
          rotation={rotation}
          spinning={spinning}
          modalOpen={result !== null}
          onBack={() => { setToast(''); setSubpage(null); }}
          onDraw={handleDraw}
        />
      )}

      {info && (
        <Modal labelId={heading('info')} onClose={() => setInfo(null)} className={info === 'odds' ? styles.dialog + ' ' + styles.oddsDialog : styles.dialog} backdropClassName={styles.backdrop}>
          <h2 id={heading('info')}>{infoPanels[info].title}</h2>
          {info === 'rules' ? <LotteryRules /> : <p>{infoPanels[info].body}</p>}
          {info === 'odds' && (
            <table className={styles.odds} aria-label="今日奖池明细">
              <thead>
                <tr>
                  <th>奖项</th><th>单份</th><th>{remainingPool === MEDAL_LOTTERY_POOL_SIZE ? '份数' : '剩余'}</th>
                  <th>{remainingPool === MEDAL_LOTTERY_POOL_SIZE ? '初始概率' : '当前概率'}</th><th>小计</th>
                </tr>
              </thead>
              <tbody>
                {MEDAL_LOTTERY_PRIZES.map(({ level, cents }, index) => (
                  <tr key={level}>
                    <th scope="row">{level}</th>
                    <td>{formatCashValue(cents)}</td>
                    <td>{stock[index].toLocaleString('zh-CN')}</td>
                    <td>{oddsFormat.format(remainingPool ? stock[index] / remainingPool : 0)}</td>
                    <td>{formatCashValue(cents * stock[index])}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" colSpan={2}>合计</th>
                  <td>{remainingPool.toLocaleString('zh-CN')}</td>
                  <td>{oddsFormat.format(remainingPool ? 1 : 0)}</td>
                  <td>{formatCashValue(MEDAL_LOTTERY_PRIZES.reduce((sum, prize, i) => sum + prize.cents * stock[i], 0))}</td>
                </tr>
              </tfoot>
            </table>
          )}
          <button type="button" className={styles.primary} onClick={() => setInfo(null)}>知道了</button>
        </Modal>
      )}
      {result && (
        <Modal labelId={heading('result')} onClose={() => setResult(null)} className={styles.dialog + ' ' + styles.result} backdropClassName={styles.backdrop}>
          <Trophy size={32} aria-hidden="true" />
          <h2 id={heading('result')}>恭喜抽中</h2>
          <strong>{result}</strong>
          <button type="button" className={styles.primary} onClick={() => setResult(null)}>收下奖励</button>
        </Modal>
      )}
      {toast && <p className={styles.toast} role="status">{toast}</p>}
    </div>
  );
}
