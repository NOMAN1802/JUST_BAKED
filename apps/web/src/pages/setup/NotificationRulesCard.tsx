import { useState } from 'react';
import { toast } from 'sonner';
import { NOTIFICATION_TYPES, NOTIFICATION_TYPE_KEYS, type NotificationRules } from '@jb/contracts';
import { Button } from '@jb/ui';
import { usePermissions } from '@/hooks/usePermissions';
import { errorMessage } from '@/lib/apiError';
import { useListRolesQuery } from '@/services/rolesApi';
import { useNotificationRulesQuery, useSaveNotificationRulesMutation } from '@/services/stockApi';

/** FR-NTF-02: which roles receive which notification. */
export const NotificationRulesCard = () => {
  const { data: rules } = useNotificationRulesQuery();
  const { data: roles = [] } = useListRolesQuery();
  return rules ? (
    <RulesEditor key={JSON.stringify(rules)} rules={rules} roles={roles.filter((r) => r.active)} />
  ) : null;
};

const RulesEditor = ({
  rules,
  roles,
}: {
  rules: NotificationRules;
  roles: { id: string; name: string }[];
}) => {
  const { can } = usePermissions();
  const editable = can('settings:edit');
  const [value, setValue] = useState<NotificationRules>(rules);
  const [save, { isLoading }] = useSaveNotificationRulesMutation();
  const dirty = JSON.stringify(value) !== JSON.stringify(rules);

  const toggle = (type: keyof NotificationRules, roleId: string) =>
    setValue((v) => {
      const list = v[type] ?? [];
      return {
        ...v,
        [type]: list.includes(roleId) ? list.filter((x) => x !== roleId) : [...list, roleId],
      };
    });

  return (
    <section className="grid gap-6 rounded-sm border border-line-soft bg-surface p-6 shadow-card lg:grid-cols-3">
      <div>
        <h2 className="font-semibold text-fg">Notifications</h2>
        <p className="mt-1 text-sm text-fg-muted">
          Which roles see each kind of notification in their bell. Approval requests only go to
          people who can approve.
        </p>
        {editable && (
          <Button
            className="mt-4"
            disabled={!dirty}
            loading={isLoading}
            onClick={() =>
              save(value)
                .unwrap()
                .then(() => toast.success('Notification settings saved'))
                .catch((e) => toast.error(errorMessage(e)))
            }
          >
            Save notifications
          </Button>
        )}
      </div>
      <div className="overflow-x-auto lg:col-span-2">
        <table className="min-w-full text-sm">
          <thead className="text-[11px] font-bold tracking-wider text-fg-muted uppercase">
            <tr>
              <th className="py-2 text-left">Notification</th>
              {roles.map((r) => (
                <th key={r.id} className="px-2 py-2 text-center">
                  {r.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line-soft">
            {NOTIFICATION_TYPE_KEYS.map((t) => (
              <tr key={t}>
                <td className="py-2 text-fg-2">{NOTIFICATION_TYPES[t].label}</td>
                {roles.map((r) => (
                  <td key={r.id} className="px-2 py-2 text-center">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-brand"
                      disabled={!editable}
                      checked={(value[t] ?? []).includes(r.id)}
                      onChange={() => toggle(t, r.id)}
                      aria-label={`${NOTIFICATION_TYPES[t].label}: ${r.name}`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};
