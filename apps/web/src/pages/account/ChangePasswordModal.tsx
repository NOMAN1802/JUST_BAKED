import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { changePasswordSchema } from '@jb/contracts';
import { Button, Modal, TextField } from '@jb/ui';
import { applyFieldErrors, errorCode, errorMessage } from '@/lib/apiError';
import { useChangePasswordMutation } from '@/services/authApi';

const formSchema = changePasswordSchema
  .and(z.object({ confirm: z.string() }))
  .refine((v) => v.confirm === v.newPassword, {
    path: ['confirm'],
    message: 'Passwords do not match',
  });
type FormValues = z.infer<typeof formSchema>;

export const ChangePasswordModal = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const [changePassword, { isLoading }] = useChangePasswordMutation();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirm: '' },
  });

  const close = () => {
    reset();
    onClose();
  };

  const onSubmit = handleSubmit(async ({ currentPassword, newPassword }) => {
    try {
      await changePassword({ currentPassword, newPassword }).unwrap();
      toast.success('Password changed. Other devices have been signed out.');
      close();
    } catch (e) {
      if (errorCode(e) === 'WRONG_PASSWORD')
        setError('currentPassword', { message: errorMessage(e) });
      else if (!applyFieldErrors(e, setError)) toast.error(errorMessage(e));
    }
  });

  return (
    <Modal
      open={open}
      onClose={close}
      title="Change password"
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="change-password" loading={isLoading}>
            Change password
          </Button>
        </>
      }
    >
      <form id="change-password" onSubmit={onSubmit} className="space-y-4" noValidate>
        <TextField
          label="Current password"
          type="password"
          autoComplete="current-password"
          error={errors.currentPassword?.message}
          {...register('currentPassword')}
        />
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          hint="At least 8 characters, with a letter and a number"
          error={errors.newPassword?.message}
          {...register('newPassword')}
        />
        <TextField
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          error={errors.confirm?.message}
          {...register('confirm')}
        />
      </form>
    </Modal>
  );
};
