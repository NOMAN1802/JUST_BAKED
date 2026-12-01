import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { resetPasswordSchema, type ResetPasswordInput, type UserDto } from '@jb/contracts';
import { Button, Modal, TextField } from '@jb/ui';
import { applyFieldErrors, errorMessage } from '@/lib/apiError';
import { useResetPasswordMutation } from '@/services/usersApi';

/** FR-USR-06: the Admin sets a new password; this also unlocks the account and signs the user out. */
export const ResetPasswordModal = ({
  user,
  onClose,
}: {
  user: UserDto | null;
  onClose: () => void;
}) => {
  const [resetPassword, { isLoading }] = useResetPasswordMutation();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { newPassword: '' },
  });

  const close = () => {
    reset();
    onClose();
  };

  const onSubmit = handleSubmit(async (body) => {
    if (!user) return;
    try {
      await resetPassword({ id: user.id, body }).unwrap();
      toast.success(`Password reset for ${user.name}`);
      close();
    } catch (e) {
      if (!applyFieldErrors(e, setError)) toast.error(errorMessage(e));
    }
  });

  return (
    <Modal
      open={!!user}
      onClose={close}
      title="Reset password"
      description={
        user
          ? `${user.name} will be signed out everywhere and must use the new password.`
          : undefined
      }
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="reset-password" loading={isLoading}>
            Reset password
          </Button>
        </>
      }
    >
      <form id="reset-password" onSubmit={onSubmit} noValidate>
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          hint="At least 8 characters, with a letter and a number"
          error={errors.newPassword?.message}
          {...register('newPassword')}
        />
      </form>
    </Modal>
  );
};
