import { computed, getCurrentInstance, ref, watch } from 'vue';
import { findUserGuide } from '@/utils/userGuide';

/**
 * The user guide of the operator page (FEATURE-2026-009, FR-03). The file is looked for when the page opens and when the language changes, not on the tap:
 * a window that opens after a request is blocked by Safari as a popup.
 */
export function useUserGuide() {
  const instance = getCurrentInstance();
  const language = computed(() => (instance?.appContext.config.globalProperties.$getLocale as (() => string) | undefined)?.() ?? '');
  /** Null = no button. */
  const userGuideUrl = ref<string | null>(null);

  watch(
    language,
    async (current) => {
      const url = await findUserGuide(current);
      // an answer for a language that is no longer shown is dropped
      if (current === language.value) {
        userGuideUrl.value = url;
      }
    },
    { immediate: true },
  );

  function openUserGuide() {
    if (userGuideUrl.value !== null) {
      window.open(userGuideUrl.value, '_blank', 'noopener');
    }
  }

  return { userGuideUrl, openUserGuide };
}
