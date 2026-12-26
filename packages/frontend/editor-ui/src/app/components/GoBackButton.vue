<script setup lang="ts">
import { useRouter } from 'vue-router';
import { useI18n } from '@n8n/i18n';

import { N8nIcon } from '@n8n/design-system';
const props = defineProps<{
	/** Overrides the default `router.back()` (used by the embed mode back button). */
	handler?: () => void;
	/** Renders a compact, icon-only ghost button (embed mode). */
	iconOnly?: boolean;
}>();

const router = useRouter();
const i18n = useI18n();

const navigateTo = () => {
	if (props.handler) {
		props.handler();
		return;
	}
	void router.back();
};
</script>

<template>
	<div
		:class="[$style.wrapper, props.iconOnly && $style.iconOnly]"
		role="button"
		tabindex="0"
		:aria-label="i18n.baseText('template.buttons.goBackButton')"
		:title="props.iconOnly ? i18n.baseText('template.buttons.goBackButton') : undefined"
		data-test-id="go-back-button"
		@click="navigateTo"
		@keydown.enter.prevent="navigateTo"
	>
		<N8nIcon :class="$style.icon" icon="arrow-left" />
		<div
			v-if="!props.iconOnly"
			:class="$style.text"
			v-text="i18n.baseText('template.buttons.goBackButton')"
		/>
	</div>
</template>

<style lang="scss" module>
.wrapper {
	display: flex;
	align-items: center;
	cursor: pointer;

	&:hover {
		.icon,
		.text {
			color: var(--color--primary);
		}
	}
}

.iconOnly {
	justify-content: center;
	width: var(--spacing--lg);
	height: var(--spacing--lg);
	border-radius: var(--radius);

	&:hover {
		background-color: var(--color--background--light-1);
	}

	.icon {
		margin-right: 0;
		font-size: var(--font-size--sm);
	}
}

.icon {
	margin-right: var(--spacing--2xs);
	color: var(--color--foreground--shade-1);
	font-size: var(--font-size--md);
}

.text {
	font-size: var(--font-size--sm);
	line-height: var(--line-height--lg);
	color: var(--color--text);
}
</style>
