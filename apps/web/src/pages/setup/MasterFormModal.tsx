import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo } from 'react';
import {
  Controller,
  useForm,
  type Control,
  type FieldValues,
  type UseFormRegister,
} from 'react-hook-form';
import { toast } from 'sonner';
import type { ZodType } from 'zod';
import { MASTER_RESOURCES } from '@jb/contracts';
import { Button, Checkbox, Modal, MultiCheckList, SelectField, TextField } from '@jb/ui';
import { applyFieldErrors, errorMessage } from '@/lib/apiError';
import {
  useCreateMasterMutation,
  useListMasterQuery,
  useUpdateMasterMutation,
  type MasterRow,
} from '@/services/masterApi';
import type { FieldSpec, MasterConfig } from './types';

/** Picker options: active rows, plus a switched-off row that is already selected. */
const useLookupOptions = (spec: FieldSpec, selected: string[]) => {
  const lookup = spec.type === 'select' || spec.type === 'multi' ? spec.lookup : undefined;
  const { data } = useListMasterQuery(
    { resource: lookup!, params: { all: 'true' } },
    { skip: !lookup },
  );
  return useMemo(() => {
    if (spec.type === 'select' && spec.options) return spec.options;
    const label =
      (spec.type === 'select' || spec.type === 'multi') && spec.lookupLabel
        ? spec.lookupLabel
        : (r: MasterRow) => String(r.name);
    return (data?.data ?? [])
      .filter((r) => r.active || selected.includes(r.id))
      .map((r) => ({ value: r.id, label: r.active ? label(r) : `${label(r)} (switched off)` }));
  }, [data, spec, selected]);
};

interface FieldProps {
  spec: FieldSpec;
  register: UseFormRegister<FieldValues>;
  control: Control<FieldValues>;
  error?: string;
}

const FormField = ({ spec, register, control, error }: FieldProps) => {
  if (spec.type === 'checkbox') {
    return (
      <div className="flex items-end pb-2">
        <Checkbox label={spec.label} description={spec.description} {...register(spec.name)} />
      </div>
    );
  }
  if (spec.type === 'select' || spec.type === 'multi') {
    return (
      <Controller
        control={control}
        name={spec.name}
        render={({ field }) => (
          <LookupField spec={spec} value={field.value} onChange={field.onChange} error={error} />
        )}
      />
    );
  }
  return (
    <TextField
      label={spec.label}
      required={spec.required}
      hint={spec.hint}
      error={error}
      type={spec.type === 'decimal' ? 'text' : spec.type}
      inputMode={spec.type === 'decimal' ? 'decimal' : undefined}
      placeholder={spec.placeholder}
      autoComplete="off"
      {...register(spec.name)}
    />
  );
};

const LookupField = ({
  spec,
  value,
  onChange,
  error,
}: {
  spec: FieldSpec;
  value: unknown;
  onChange: (v: unknown) => void;
  error?: string;
}) => {
  const selected = Array.isArray(value) ? (value as string[]) : value ? [String(value)] : [];
  const options = useLookupOptions(spec, selected);
  if (spec.type === 'multi') {
    return (
      <MultiCheckList
        label={spec.label}
        options={options}
        value={selected}
        onChange={onChange}
        error={error}
        hint={spec.hint}
      />
    );
  }
  return (
    <SelectField
      label={spec.label}
      required={spec.required}
      hint={spec.hint}
      error={error}
      placeholder="Pick one"
      options={options}
      value={String(value ?? '')}
      onChange={(e) => onChange(e.target.value)}
    />
  );
};

export interface MasterFormModalProps {
  config: MasterConfig;
  /** null = new row; undefined = closed. */
  row: MasterRow | null | undefined;
  onClose: () => void;
}

export const MasterFormModal = ({ config, row, onClose }: MasterFormModalProps) =>
  row === undefined ? null : (
    <MasterForm key={row?.id ?? 'new'} config={config} row={row} onClose={onClose} />
  );

const MasterForm = ({
  config,
  row,
  onClose,
}: {
  config: MasterConfig;
  row: MasterRow | null;
  onClose: () => void;
}) => {
  const schema = MASTER_RESOURCES[config.resource].create as unknown as ZodType<
    FieldValues,
    FieldValues
  >;
  const [create, createState] = useCreateMasterMutation();
  const [update, updateState] = useUpdateMasterMutation();
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FieldValues>({ resolver: zodResolver(schema), defaultValues: config.toForm(row) });

  const onSubmit = handleSubmit(async (body) => {
    try {
      if (row) await update({ resource: config.resource, id: row.id, body }).unwrap();
      else await create({ resource: config.resource, body }).unwrap();
      toast.success(
        `${config.singular[0]!.toUpperCase()}${config.singular.slice(1)} ${row ? 'updated' : 'created'}`,
      );
      onClose();
    } catch (e) {
      if (!applyFieldErrors(e, setError)) toast.error(errorMessage(e));
    }
  });

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={row ? `Edit ${config.singular}` : `New ${config.singular}`}
      description={row && typeof row.name === 'string' ? row.name : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="master-form"
            loading={createState.isLoading || updateState.isLoading}
          >
            {row ? 'Save changes' : `Create ${config.singular}`}
          </Button>
        </>
      }
    >
      <form id="master-form" onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
        {config.fields.map((spec) => (
          <div key={spec.name} className={spec.wide ? 'sm:col-span-2' : undefined}>
            <FormField
              spec={spec}
              register={register}
              control={control}
              error={errors[spec.name]?.message as string | undefined}
            />
          </div>
        ))}
      </form>
    </Modal>
  );
};
