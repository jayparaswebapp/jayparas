'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/users/current';
import { rpcErrorMessageKey } from '@/lib/rpc/errors';
import { mobileToSyntheticEmail } from '@/lib/auth/synthetic-email';
import type { ActionResult } from '@/lib/rpc/action-result';

const RoleEnum = z.enum([
  'super_admin',
  'supervisor',
  'centre_manager',
  'accountant',
  'order_staff',
]);

const CreateSchema = z.object({
  full_name: z.string().trim().min(1, 'admin.users.errors.fullNameRequired'),
  mobile: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, 'admin.users.errors.invalidMobile'),
  pin: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'admin.users.errors.invalidPin'),
  role: RoleEnum,
  location_ids: z.array(z.string().uuid()),
});

const UpdateSchema = z.object({
  id: z.string().uuid(),
  full_name: z.string().trim().min(1, 'admin.users.errors.fullNameRequired'),
  role: RoleEnum,
  is_active: z.coerce.boolean(),
  location_ids: z.array(z.string().uuid()),
});

const DestructiveSchema = z.object({ id: z.string().uuid() });

const ResetPinSchema = z.object({
  id: z.string().uuid(),
  pin: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'admin.users.errors.invalidPin'),
  pin_confirm: z.string().trim(),
});

export async function createAppUserAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireRole(['super_admin']);

  const parsed = CreateSchema.safeParse({
    full_name: formData.get('full_name'),
    mobile: formData.get('mobile'),
    pin: formData.get('pin'),
    role: formData.get('role'),
    location_ids: formData.getAll('location_ids').map((v) => String(v)),
  });
  if (!parsed.success) {
    return {
      ok: false,
      messageKey: parsed.error.issues[0]?.message ?? 'common.errors.invalidInput',
    };
  }

  if (parsed.data.role === 'centre_manager' && parsed.data.location_ids.length === 0) {
    return { ok: false, messageKey: 'admin.users.errors.centreManagerLocationsRequired' };
  }

  const admin = createAdminClient();
  const { data: created, error: authError } = await admin.auth.admin.createUser({
    email: mobileToSyntheticEmail(parsed.data.mobile),
    password: parsed.data.pin,
    email_confirm: true,
  });
  if (authError || !created.user) {
    return { ok: false, messageKey: 'common.errors.unknownError' };
  }

  const supabase = createClient();
  const { error } = await supabase.rpc('create_app_user', {
    p_auth_user_id: created.user.id,
    p_full_name: parsed.data.full_name,
    p_mobile: parsed.data.mobile,
    p_role: parsed.data.role,
    p_location_ids: parsed.data.location_ids,
    p_reason: '',
  });

  if (error) {
    // Roll back the orphan auth user.
    await admin.auth.admin.deleteUser(created.user.id);
    return { ok: false, messageKey: rpcErrorMessageKey(error) };
  }

  revalidatePath('/admin/users');
  redirect('/admin/users');
}

export async function updateAppUserAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireRole(['super_admin']);

  const parsed = UpdateSchema.safeParse({
    id: formData.get('id'),
    full_name: formData.get('full_name'),
    role: formData.get('role'),
    is_active: formData.get('is_active') === 'on',
    location_ids: formData.getAll('location_ids').map((v) => String(v)),
  });
  if (!parsed.success) {
    return {
      ok: false,
      messageKey: parsed.error.issues[0]?.message ?? 'common.errors.invalidInput',
    };
  }

  if (parsed.data.role === 'centre_manager' && parsed.data.location_ids.length === 0) {
    return { ok: false, messageKey: 'admin.users.errors.centreManagerLocationsRequired' };
  }

  const supabase = createClient();
  const { error } = await supabase.rpc('update_app_user', {
    p_id: parsed.data.id,
    p_full_name: parsed.data.full_name,
    p_role: parsed.data.role,
    p_is_active: parsed.data.is_active,
    p_location_ids: parsed.data.location_ids,
    p_reason: '',
  });
  if (error) return { ok: false, messageKey: rpcErrorMessageKey(error) };

  revalidatePath('/admin/users');
  redirect('/admin/users');
}

export async function softDeleteAppUserAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireRole(['super_admin']);
  const parsed = DestructiveSchema.safeParse({ id: formData.get('id') });
  if (!parsed.success)
    return {
      ok: false,
      messageKey: parsed.error.issues[0]?.message ?? 'common.errors.invalidInput',
    };

  const supabase = createClient();
  const { error } = await supabase.rpc('soft_delete_app_user', {
    p_id: parsed.data.id,
    p_reason: '',
  });
  if (error) return { ok: false, messageKey: rpcErrorMessageKey(error) };

  revalidatePath('/admin/users');
  redirect('/admin/users');
}

export async function restoreAppUserAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireRole(['super_admin']);
  const parsed = DestructiveSchema.safeParse({ id: formData.get('id') });
  if (!parsed.success)
    return {
      ok: false,
      messageKey: parsed.error.issues[0]?.message ?? 'common.errors.invalidInput',
    };

  const supabase = createClient();
  const { error } = await supabase.rpc('restore_app_user', {
    p_id: parsed.data.id,
    p_reason: '',
  });
  if (error) return { ok: false, messageKey: rpcErrorMessageKey(error) };

  revalidatePath('/admin/users');
  redirect('/admin/users');
}

/**
 * Reset PIN — super_admin sets a new 6-digit PIN for another user.
 * Uses the service-role client (same as createAppUserAction) to update the
 * auth password, then writes an audit row via log_pin_reset.
 */
export async function resetUserPinAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const caller = await requireRole(['super_admin']);

  const parsed = ResetPinSchema.safeParse({
    id: formData.get('id'),
    pin: formData.get('pin'),
    pin_confirm: formData.get('pin_confirm'),
  });
  if (!parsed.success) {
    return {
      ok: false,
      messageKey: parsed.error.issues[0]?.message ?? 'common.errors.invalidInput',
    };
  }
  if (parsed.data.pin !== parsed.data.pin_confirm) {
    return { ok: false, messageKey: 'admin.users.errors.pinMismatch' };
  }
  if (parsed.data.id === caller.id) {
    return { ok: false, messageKey: 'common.errors.cannotModifySelf' };
  }

  const admin = createAdminClient();
  const { data: target } = await admin
    .from('app_users')
    .select('auth_user_id')
    .eq('id', parsed.data.id)
    .is('deleted_at', null)
    .maybeSingle();
  if (!target?.auth_user_id) {
    return { ok: false, messageKey: 'common.errors.unknownError' };
  }

  const { error: authError } = await admin.auth.admin.updateUserById(target.auth_user_id, {
    password: parsed.data.pin,
  });
  if (authError) {
    return { ok: false, messageKey: 'common.errors.unknownError' };
  }

  // Audit row (non-blocking: the PIN is already changed).
  await admin.rpc('log_pin_reset', {
    p_caller_id: caller.id,
    p_target_id: parsed.data.id,
    p_reason: '',
  });

  // Clear old failed attempts so the user isn't stuck in the 15-min lockout.
  const { data: targetRow } = await admin
    .from('app_users')
    .select('mobile')
    .eq('id', parsed.data.id)
    .maybeSingle();
  if (targetRow?.mobile) {
    await admin
      .from('login_attempts')
      .delete()
      .eq('mobile', targetRow.mobile)
      .eq('success', false);
  }

  return { ok: true };
}
