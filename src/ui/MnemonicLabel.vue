<script setup lang="ts">
import { computed } from 'vue';

/**
 * A menu label with its access key underlined, as in classic Windows menus. A label in Latin
 * letters underlines its letter, at the start of a word where it can. A label with letters of
 * another script, such as Chinese, Japanese or Korean, shows the letter in parentheses after the
 * text and before a final "…".
 */
const props = defineProps<{ label: string; mnemonic: string }>();
// The class matches a letter that is not Latin.
const latin = computed(() => !/[^\p{Script=Latin}\P{L}]/u.test(props.label));
const index = computed(() => {
  if (!latin.value) return -1;
  const text = props.label.toLowerCase();
  const first = text.indexOf(props.mnemonic);
  for (let at = first; at >= 0; at = text.indexOf(props.mnemonic, at + 1))
    if (at === 0 || !/\p{L}/u.test(text.charAt(at - 1))) return at;
  return first;
});
const ellipsis = computed(() => (props.label.endsWith('…') ? '…' : ''));
</script>

<template>
  <span v-if="index >= 0"
    >{{ label.slice(0, index) }}<u>{{ label[index] }}</u>{{ label.slice(index + 1) }}</span
  >
  <span v-else
    >{{ label.slice(0, label.length - ellipsis.length)
    }}<span aria-hidden="true">(<u>{{ mnemonic.toUpperCase() }}</u>)</span>{{ ellipsis }}</span
  >
</template>
