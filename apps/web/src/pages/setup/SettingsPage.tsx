import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ImagePlus, Trash2 } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  OIL_SPLIT_METHODS,
  settingsUpdateSchema,
  type SettingKey,
  type SettingsUpdate,
} from '@jb/contracts';
import { Button, PageHeader, SelectField, TextField } from '@jb/ui';
import { usePermissions } from '@/hooks/usePermissions';
import { errorMessage } from '@/lib/apiError';
import { ForbiddenPage } from '@/pages/ForbiddenPage';
import { NotificationRulesCard } from './NotificationRulesCard';
import { useGetSettingsQuery, useUpdateSettingsMutation } from '@/services/settingsApi';

const LOGO_MAX_BYTES = 200 * 1024;

/*
 * Setting keys contain dots ("company.logo"), which react-hook-form reads as nested paths.
 * The form uses "company__logo" instead and converts back on save.
 */
const enc = (k: string) => k.replace('.', '__');
const decode = (k: string) => k.replace('__', '.');
const formSchema = z.object(
  Object.fromEntries(Object.entries(settingsUpdateSchema.shape).map(([k, v]) => [enc(k), v])),
);
type FormValues = Record<string, unknown>;
const toForm = (v: object): FormValues =>
  Object.fromEntries(Object.entries(v).map(([k, x]) => [enc(k), x]));
const fromForm = (v: FormValues) =>
  Object.fromEntries(Object.entries(v).map(([k, x]) => [decode(k), x])) as SettingsUpdate;

const Section = ({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) => (
  <section className="grid gap-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:grid-cols-3">
    <div>
      <h2 className="font-semibold text-slate-900">{title}</h2>
      <p className="mt-1 text-sm text-slate-500">{description}</p>
    </div>
    <div className="grid gap-4 sm:grid-cols-2 lg:col-span-2">{children}</div>
  </section>
);

/** FR-SET-11: company, security and business-rule settings. */
export const SettingsPage = () => {
  const { can } = usePermissions();
  const { data } = useGetSettingsQuery(undefined, { skip: !can('settings:view') });
  const [save, { isLoading }] = useUpdateSettingsMutation();
  const editable = can('settings:edit');

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    setError,
    control,
    formState: { errors, isDirty },
  } = useForm<FormValues>({ resolver: zodResolver(formSchema) });

  useEffect(() => {
    if (data) reset(toForm(data.values));
  }, [data, reset]);

  const logo = useWatch({ control, name: enc('company.logo') }) as string | null | undefined;

  if (!can('settings:view')) return <ForbiddenPage />;

  const onLogo = (file: File | undefined) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/svg+xml'].includes(file.type)) {
      toast.error('Use a PNG, JPEG or SVG image');
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      toast.error('The logo must be under 200 KB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () =>
      setValue(enc('company.logo'), String(reader.result), { shouldDirty: true });
    reader.readAsDataURL(file);
  };

  const onSubmit = handleSubmit(async (values) => {
    try {
      const saved = await save(fromForm(values)).unwrap();
      reset(toForm(saved.values));
      toast.success('Settings saved');
    } catch (e) {
      // Server field errors use the dotted keys.
      const fields =
        (e as { data?: { errors?: { path: string; message: string }[] } }).data?.errors ?? [];
      fields.forEach((f) => setError(enc(f.path), { message: f.message }));
      if (!fields.length) toast.error(errorMessage(e));
    }
  });

  const err = (key: SettingKey) => errors[enc(key)]?.message as string | undefined;
  const field = (key: SettingKey, label: string, hint?: string, suffix?: string) => (
    <TextField
      label={suffix ? `${label} (${suffix})` : label}
      hint={hint}
      inputMode="decimal"
      disabled={!editable}
      error={err(key)}
      {...register(enc(key))}
    />
  );

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      <Link
        to="/setup"
        className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand"
      >
        <ArrowLeft className="h-4 w-4" /> Setup
      </Link>
      <PageHeader
        title="Company and system settings"
        description="Changes apply at once and are recorded in the audit log."
        actions={
          editable && (
            <>
              <Button
                variant="secondary"
                disabled={!isDirty}
                onClick={() => data && reset(data.values)}
              >
                Discard
              </Button>
              <Button type="submit" disabled={!isDirty} loading={isLoading}>
                Save settings
              </Button>
            </>
          )
        }
      />

      <Section
        title="Company"
        description="Shown in the app and on every report and PDF. The company name is used until a logo is added."
      >
        <TextField
          label="Company name"
          required
          disabled={!editable}
          error={err('company.name')}
          {...register(enc('company.name'))}
        />
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-slate-700">Logo</p>
          <div className="flex items-center gap-3">
            <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
              {logo ? (
                <img src={logo} alt="Company logo" className="h-full w-full object-contain" />
              ) : (
                <span className="text-xs text-slate-400">None</span>
              )}
            </div>
            {editable && (
              <div className="flex gap-2">
                <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <ImagePlus className="h-4 w-4" /> {logo ? 'Replace' : 'Upload'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/svg+xml"
                    className="sr-only"
                    onChange={(e) => onLogo(e.target.files?.[0])}
                  />
                </label>
                {logo && (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Trash2 className="h-4 w-4" />}
                    onClick={() => setValue(enc('company.logo'), null, { shouldDirty: true })}
                  >
                    Remove
                  </Button>
                )}
              </div>
            )}
          </div>
          <p className="text-xs text-slate-400">PNG, JPEG or SVG, under 200 KB</p>
        </div>
        {data &&
          (
            Object.entries({
              Currency: data.fixed.currency,
              'Time zone': data.fixed.timeZone,
              'Date format': data.fixed.dateFormat,
            }) as [string, string][]
          ).map(([label, value]) => (
            <TextField
              key={label}
              label={label}
              value={value}
              disabled
              readOnly
              hint="Fixed for Release 1"
            />
          ))}
      </Section>

      <Section
        title="Sign-in security"
        description="FR-USR-07: account lockout and the idle timeout."
      >
        {field('session.idleMinutes', 'Sign out after idle', 'Between 5 and 480', 'minutes')}
        {field('auth.maxFailedLogins', 'Failed sign-ins before lock', 'Between 3 and 20')}
        {field('auth.lockMinutes', 'Lock for', undefined, 'minutes')}
      </Section>

      <Section
        title="Business rules"
        description="Limits used by purchases, production, oil batches and leftovers."
      >
        <SelectField
          label="Default oil cost split"
          disabled={!editable}
          hint="Staff can switch method per batch (FR-OIL-06)"
          options={OIL_SPLIT_METHODS.map((m) => ({
            value: m,
            label: m === 'output_weight' ? 'By weight of food made' : 'By staff estimate (%)',
          }))}
          error={err('oil.defaultSplitMethod')}
          {...register(enc('oil.defaultSplitMethod'))}
        />
        {field('oil.reminderDays', 'Remind about open oil batches after', 'FR-OIL-07', 'days')}
        {field(
          'production.varianceReasonPct',
          'Ask for a reason when usage differs by more than',
          'FR-PRD-03',
          '%',
        )}
        {field(
          'purchase.priceVariancePct',
          'Flag purchase prices that differ by more than',
          'FR-PUR-07',
          '%',
        )}
        {field('leftover.approvalValue', 'Leftovers need approval above', 'FR-LFT-06', '৳')}
        {field(
          'transaction.maxBackdateDays',
          'Allow back-dating up to',
          'Older dates need Admin approval (BR-15)',
          'days',
        )}
        {field(
          'sales.syncMinutes',
          'Pull sales from the sales app every',
          'When a sales app connection is set up (FR-SAL-01)',
          'minutes',
        )}
      </Section>
      <NotificationRulesCard />
    </form>
  );
};
