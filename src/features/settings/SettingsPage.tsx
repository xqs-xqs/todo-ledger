import { ChevronLeft } from "lucide-react";
import { useId, useRef, type ReactNode } from "react";

import { Page, PageHeader } from "@/components/page";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { copy } from "@/copy";
import { useOffline } from "@/data/offline";
import { usePoolItems } from "@/data/queries";
import { countInPool } from "@/domain/pools";
import {
  LATEST_DAY_BOUNDARY,
  SETTING_RANGES,
  draftText,
  editSetting,
  isSettingsDraft,
  poolExpiryField,
  poolLimitField,
  settingProblems,
  type SettingField,
  type SettingProblem,
  type SettingsDraft,
} from "@/domain/settings";
import { POOLS, type Settings } from "@/domain/types";
import { useRestoredState } from "@/hooks/useRestoredState";
import { useRestoredWindowScroll } from "@/hooks/useRestoredScroll";
import { useAppearance, useTheme } from "@/hooks/useTheme";
import { APPEARANCES, setAppearance, setTheme, THEMES } from "@/lib/theme";
import { cn } from "@/lib/utils";

import { TagMergeSection } from "./TagMergeSection";
import { useSaveSettings } from "./useSaveSettings";
import "./appearance.css";

const DEFER_BASES = ["delay_days", "defer_streak"] as const;
/** 周报在星期几的选项：一到日（存的是 0–6，0 是星期日） */
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0] as const;
/** 开关的格子里存的是 "true" / "false" */
const SWITCH = ["true", "false"] as const;

// 类名要写完整，Tailwind 靠扫描源码里的字面量生成样式
const LEVEL_CLASSES = ["text-delay-1", "text-delay-2", "text-delay-3"] as const;
const LEVEL_FIELDS = [
  "delay_levels.0",
  "delay_levels.1",
  "delay_levels.2",
] as const;

interface Props {
  /** 现在的设置（主页取好的） */
  settings: Settings;
  onBack: () => void;
}

/**
 * 设置页：最上面是只管这台设备的（日夜模式），点了马上生效；下面是存在服务器上的设置。
 * 阈值、上限、提醒时间、各池过期天数都在这里改。改了的格子点“保存”一次提交，保存后马上生效。
 * 规则（范围、先后、和别处的修改合并）在 src/domain/settings.ts。
 * 写了一半的修改存在本机：返回、关掉程序再打开都还在，“撤销修改”才清掉。
 */
export function SettingsPage({ settings, onBack }: Props) {
  const [draft, setDraft] = useRestoredState<SettingsDraft>(
    "settings-draft",
    {},
    isSettingsDraft,
  );
  useRestoredWindowScroll("settings", true);
  const poolItems = usePoolItems().data;
  const { save, busy } = useSaveSettings();
  // 离线时（v0.2）照样能改格子（草稿存在本机），连上了才能保存
  const offline = useOffline();
  const problems = settingProblems(draft, settings);
  const dirty = Object.keys(draft).length > 0;
  const invalid = Object.keys(problems).length > 0;

  const field = (name: SettingField) => ({
    value: draftText(draft, settings, name),
    onChange: (text: string) =>
      setDraft((current) => editSetting(current, settings, name, text)),
    problem: problems[name],
  });
  const basis = field("defer_basis");
  const emailSwitch = field("recurring_email_enabled");
  const basisValue = DEFER_BASES.find((option) => option === basis.value);

  // 重试时重新提交表单，用的是那时的草稿（失败后可能又改过），不是失败那一次的
  const form = useRef<HTMLFormElement>(null);
  async function submit() {
    setDraft(await save(draft, () => form.current?.requestSubmit()));
  }

  return (
    <Page>
      <Button variant="ghost" size="sm" className="-ml-2" onClick={onBack}>
        <ChevronLeft />
        {copy.settings.back}
      </Button>
      <PageHeader
        title={copy.settings.title}
        subtitle={dirty ? copy.settings.unsaved : undefined}
      />
      <DeviceSection />
      <form
        ref={form}
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (dirty && !invalid && !offline) void submit();
        }}
      >
        {/* 提交期间不能再改，免得保存回来时把刚填的冲掉 */}
        <fieldset disabled={busy} className="space-y-4">
          <Section title={copy.settings.sections.day}>
            <TimeRow
              label={copy.settings.dayBoundary.label}
              hint={copy.settings.dayBoundary.hint(LATEST_DAY_BOUNDARY)}
              {...field("day_boundary")}
            />
            <TimeRow
              label={copy.settings.reminder.label}
              hint={copy.settings.reminder.hint}
              {...field("review_reminder_time")}
            />
            <WeekdayRow
              label={copy.settings.weeklyDay.label}
              hint={copy.settings.weeklyDay.hint}
              {...field("weekly_report_day")}
            />
          </Section>

          <Section title={copy.settings.sections.schedule}>
            <NumberRow
              label={copy.settings.dailyLimit.label}
              unit={copy.settings.dailyLimit.unit}
              hint={copy.settings.dailyLimit.hint}
              range={SETTING_RANGES.daily_limit}
              {...field("daily_limit")}
            />
            <Row label={copy.settings.deferBasis.label} problem={basis.problem}>
              <Segmented
                options={DEFER_BASES}
                value={basisValue ?? "delay_days"}
                labels={copy.settings.deferBasis.options}
                onChange={basis.onChange}
                className="w-56"
              />
            </Row>
            <NumberRow
              label={copy.settings.deferThreshold.label}
              unit={
                copy.settings.deferThreshold.units[basisValue ?? "delay_days"]
              }
              hint={
                copy.settings.deferThreshold.hints[basisValue ?? "delay_days"]
              }
              range={SETTING_RANGES.defer_threshold}
              {...field("defer_threshold")}
            />
            <div className="space-y-2">
              <div>
                <p className="text-sm font-medium">
                  {copy.settings.delayLevels.label}
                </p>
                <p className="text-muted-foreground text-xs">
                  {copy.settings.delayLevels.hint}
                </p>
              </div>
              {LEVEL_FIELDS.map((name, index) => (
                <NumberRow
                  key={name}
                  label={copy.settings.delayLevels.names[index]!}
                  labelClassName={LEVEL_CLASSES[index]}
                  before={copy.settings.delayLevels.before}
                  unit={copy.settings.delayLevels.after}
                  range={SETTING_RANGES.delay_levels}
                  {...field(name)}
                />
              ))}
            </div>
            <NumberRow
              label={copy.settings.dueLead.label}
              unit={copy.settings.dueLead.unit}
              hint={copy.settings.dueLead.hint}
              range={SETTING_RANGES.due_lead_days}
              {...field("due_lead_days")}
            />
          </Section>

          <Section title={copy.settings.sections.pools}>
            <NumberRow
              label={copy.settings.poolFullListSize.label}
              unit={copy.settings.poolFullListSize.unit}
              hint={copy.settings.poolFullListSize.hint}
              range={SETTING_RANGES.pool_full_list_size}
              {...field("pool_full_list_size")}
            />
            <div className="space-y-2">
              <p className="text-sm font-medium">
                {copy.settings.poolLimits.label}
              </p>
              {POOLS.map((pool) => {
                const limit = field(poolLimitField(pool));
                const count = poolItems && countInPool(poolItems, pool);
                // 和现在的上限比（还没保存的不算），超出的提示一下：已有的不删，回到上限以下前加不进新的
                const over =
                  count !== undefined && count > settings.pool_limits[pool];
                return (
                  <NumberRow
                    key={pool}
                    label={copy.pools.names[pool]}
                    before={
                      count === undefined
                        ? undefined
                        : copy.settings.poolLimits.count(count)
                    }
                    unit={copy.settings.poolLimits.unit}
                    hint={over ? copy.settings.poolLimits.over : undefined}
                    hintClassName="text-delay-2"
                    range={SETTING_RANGES.pool_limits}
                    {...limit}
                  />
                );
              })}
            </div>
            <div className="space-y-2">
              <div>
                <p className="text-sm font-medium">
                  {copy.settings.poolExpiry.label}
                </p>
                <p className="text-muted-foreground text-xs">
                  {copy.settings.poolExpiry.hint}
                </p>
              </div>
              {POOLS.map((pool) => (
                <NumberRow
                  key={pool}
                  label={copy.pools.names[pool]}
                  unit={copy.settings.poolExpiry.unit}
                  range={SETTING_RANGES.pool_expiry_days}
                  {...field(poolExpiryField(pool))}
                />
              ))}
            </div>
            <NumberRow
              label={copy.settings.renewLimit.label}
              unit={copy.settings.renewLimit.unit}
              hint={copy.settings.renewLimit.hint}
              placeholder={copy.settings.renewLimit.placeholder}
              range={SETTING_RANGES.renew_limit}
              {...field("renew_limit")}
            />
          </Section>

          <Section title={copy.settings.sections.recurring}>
            <TextRow
              label={copy.settings.recurringRemind.label}
              unit={copy.settings.recurringRemind.unit}
              hint={copy.settings.recurringRemind.hint}
              placeholder={copy.settings.recurringRemind.placeholder}
              inputMode="numeric"
              {...field("recurring_remind_days")}
            />
            <Row
              label={copy.settings.recurringEmail.label}
              hint={copy.settings.recurringEmail.hint}
              problem={emailSwitch.problem}
            >
              <Segmented
                options={SWITCH}
                value={emailSwitch.value === "false" ? "false" : "true"}
                labels={copy.settings.recurringEmail.options}
                onChange={emailSwitch.onChange}
                className="w-28"
              />
            </Row>
            <TextRow
              label={copy.settings.recurringEmail.to}
              placeholder={copy.settings.recurringEmail.toPlaceholder}
              type="email"
              inputMode="email"
              {...field("recurring_email_to")}
            />
            <TimeRow
              label={copy.settings.recurringEmail.time}
              hint={copy.settings.recurringEmail.timeHint}
              {...field("recurring_email_time")}
            />
          </Section>
        </fieldset>

        {/* 保存按钮贴在窗口底部，改了下面的格子不用滚回去 */}
        <div className="bg-background/95 sticky bottom-0 flex justify-end gap-2 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
          {dirty && (
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => setDraft({})}
            >
              {copy.settings.discard}
            </Button>
          )}
          <Button type="submit" disabled={!dirty || invalid || busy || offline}>
            {busy ? copy.settings.saving : copy.settings.save}
          </Button>
        </div>
      </form>

      {/* 标签合并点了马上生效，不经过上面的“保存” */}
      <Section title={copy.tags.merge.title}>
        <TagMergeSection />
      </Section>
    </Page>
  );
}

/** 只管这台设备的设置：存在本机，不进服务器，所以不经过下面的“保存”。 */
function DeviceSection() {
  const theme = useTheme();
  const appearance = useAppearance();
  return (
    <Section title={copy.settings.sections.device}>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">
          {copy.settings.appearance.label}
        </legend>
        <div className="appearance-picker">
          {APPEARANCES.map((option) => (
            <label key={option} data-sample={option}>
              <input
                type="radio"
                name="appearance"
                value={option}
                aria-label={copy.settings.appearance.options[option]}
                aria-describedby={"sample-" + option}
                checked={appearance === option}
                onChange={() => setAppearance(option)}
              />
              <span className="sample-page" aria-hidden>
                <i />
                <i />
                <i />
              </span>
              <span>
                <strong>{copy.settings.appearance.options[option]}</strong>
                <small id={"sample-" + option}>
                  {copy.settings.appearance.hints[option]}
                </small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Row label={copy.settings.theme.label} hint={copy.settings.theme.hint}>
        <Segmented
          options={THEMES}
          value={theme}
          labels={copy.settings.theme.options}
          onChange={setTheme}
          className="w-56 max-w-[calc(100vw-8.5rem)] [&>button]:px-1"
        />
      </Row>
    </Section>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="bg-card text-card-foreground space-y-4 rounded-xl border p-4">
      <h2 className="text-muted-foreground text-sm">{title}</h2>
      {children}
    </section>
  );
}

/** 一行：左边名字，右边输入；下面是说明，填得不对时再加一行红字。 */
function Row({
  id,
  label,
  labelClassName,
  hint,
  hintClassName,
  problem,
  children,
}: {
  id?: string;
  label: string;
  labelClassName?: string;
  hint?: string;
  hintClassName?: string;
  problem?: SettingProblem;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-3">
        {id ? (
          <label
            htmlFor={id}
            className={cn("text-sm font-medium", labelClassName)}
          >
            {label}
          </label>
        ) : (
          <span className={cn("text-sm font-medium", labelClassName)}>
            {label}
          </span>
        )}
        <div className="flex shrink-0 items-center gap-2 text-sm">
          {children}
        </div>
      </div>
      {hint && (
        <p className={cn("text-muted-foreground text-xs", hintClassName)}>
          {hint}
        </p>
      )}
      {problem && (
        <p role="alert" className="text-destructive text-xs">
          {problemText(problem)}
        </p>
      )}
    </div>
  );
}

interface InputRowProps {
  label: string;
  labelClassName?: string;
  hint?: string;
  hintClassName?: string;
  value: string;
  onChange: (text: string) => void;
  problem?: SettingProblem;
}

function TimeRow({ value, onChange, problem, ...row }: InputRowProps) {
  const id = useId();
  return (
    <Row id={id} problem={problem} {...row}>
      <Input
        id={id}
        type="time"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={problem !== undefined}
        // 12 小时制的系统上写成“10:30 PM”，留够宽度（手机上字号大一号，再宽一点）
        className="w-36 md:w-32"
      />
    </Row>
  );
}

/** 选星期几：用系统自带的下拉，iPhone 上是滚轮，七个选项排不下一行。 */
function WeekdayRow({ value, onChange, problem, ...row }: InputRowProps) {
  const id = useId();
  return (
    <Row id={id} problem={problem} {...row}>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={problem !== undefined}
        className="border-input dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive h-9 w-28 rounded-md border bg-transparent px-3 text-base shadow-xs outline-none focus-visible:ring-[3px] md:text-sm"
      >
        {WEEKDAYS.map((day) => (
          <option key={day} value={String(day)}>
            {copy.dates.weekdays[day]}
          </option>
        ))}
      </select>
    </Row>
  );
}

function TextRow({
  value,
  onChange,
  problem,
  unit,
  placeholder,
  inputMode,
  type = "text",
  ...row
}: InputRowProps & {
  unit?: string;
  placeholder?: string;
  inputMode?: "numeric" | "email";
  type?: "text" | "email";
}) {
  const id = useId();
  return (
    <Row id={id} problem={problem} {...row}>
      <Input
        id={id}
        type={type}
        inputMode={inputMode}
        autoCapitalize="off"
        autoCorrect="off"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={problem !== undefined}
        // 邮箱地址长，靠左写才看得到开头
        className={type === "email" ? "w-56" : "w-40 text-right"}
      />
      {unit && <span className="text-muted-foreground">{unit}</span>}
    </Row>
  );
}

function NumberRow({
  value,
  onChange,
  problem,
  range,
  before,
  unit,
  placeholder,
  ...row
}: InputRowProps & {
  range: { min: number; max: number };
  /** 空着时显示的字（续期上限空着是“不限”） */
  placeholder?: string;
  /** 输入框前面的字（“已拖”） */
  before?: string;
  /** 输入框后面的单位 */
  unit: string;
}) {
  const id = useId();
  return (
    <Row id={id} problem={problem} {...row}>
      {before && <span className="text-muted-foreground">{before}</span>}
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={range.min}
        max={range.max}
        step={1}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={problem !== undefined}
        className="w-20 text-right"
      />
      <span className="text-muted-foreground">{unit}</span>
    </Row>
  );
}

function problemText(problem: SettingProblem): string {
  const { problems } = copy.settings;
  switch (problem.code) {
    case "range":
      return problems.range(problem.min, problem.max);
    case "late_boundary":
      return problems.late_boundary(problem.latest);
    case "time":
    case "level_order":
    case "choice":
    case "remind_days":
    case "email":
      return problems[problem.code];
  }
}
