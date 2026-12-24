import { computed, ref, type Ref } from 'vue';

export interface MultiselectOption {
  value: string;
  name: string;
}

/**
 * Filter of a multiple selection in the flyout of a select (FlexInput `#flyout` with a search field and a FlexMultiselectList).
 * The list only gets the visible rows ("Select all" then works on them only); chosen values that the filter hides stay chosen.
 */
export function useMultiselectFilter(options: Readonly<Ref<MultiselectOption[]>>) {
  const query = ref('');

  const visibleOptions = computed(() => {
    const text = query.value.trim().toLocaleLowerCase();
    return text === '' ? options.value : options.value.filter((option) => option.name.toLocaleLowerCase().includes(text));
  });

  const visibleValues = computed(() => new Set<string>(visibleOptions.value.map((option) => option.value)));

  function setQuery(value: unknown) {
    query.value = String(value ?? '');
  }

  /** The chosen values the list shows. */
  function visibleSelected(value: unknown): string[] {
    return toIds(value).filter((id) => visibleValues.value.has(id));
  }

  /** The whole new selection: the hidden chosen values, plus the visible ones the list hands back. */
  function merge(value: unknown, picked: unknown): string[] {
    const hidden = toIds(value).filter((id) => !visibleValues.value.has(id));
    return [...hidden, ...toIds(picked).filter((id) => visibleValues.value.has(id))];
  }

  return { query, setQuery, visibleOptions, visibleSelected, merge };
}

/** The options with the given chosen values on top; both groups keep their order. */
export function chosenFirst<T extends MultiselectOption>(options: T[], chosenIds: string[]): T[] {
  const chosen = new Set(chosenIds);
  return [...options.filter((option) => chosen.has(option.value)), ...options.filter((option) => !chosen.has(option.value))];
}

function toIds(value: unknown): string[] {
  return Array.isArray(value) ? value.map((id) => String(id)) : [];
}
