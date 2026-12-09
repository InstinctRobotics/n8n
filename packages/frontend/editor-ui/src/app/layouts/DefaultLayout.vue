<script lang="ts" setup>
import BaseLayout from './BaseLayout.vue';
import AppSidebar from '@/app/components/app/AppSidebar.vue';
import { useEmbedMode } from '@/app/composables/useEmbedMode';

const { isEmbedMode } = useEmbedMode();
</script>

<template>
	<BaseLayout>
		<template v-if="!isEmbedMode" #sidebar>
			<AppSidebar />
		</template>
		<RouterView />
	</BaseLayout>
</template>
