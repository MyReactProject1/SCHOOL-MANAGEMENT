import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../contexts/AuthContext';

export function useAuditLog() {
  const { user } = useAuth();

  const logAction = async (action, entity, entityId = null, details = {}) => {
    if (!user) return;
    await supabase.from('audit_logs').insert({
      user_id: user.id,
      action,
      entity,
      entity_id: entityId ? String(entityId) : null,
      details,
    });
  };

  return { logAction };
}
