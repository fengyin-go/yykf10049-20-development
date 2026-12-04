import { createRouter, createWebHistory } from 'vue-router'

import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'
import PhotoClaimView from '@/views/PhotoClaimView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    // 照片认领候选 / 封袋补证清单：专项流程页（静态路径优先于 :moduleKey）。
    {
      path: '/photo-claim',
      name: 'photo-claim',
      component: PhotoClaimView,
      props: { initialTab: 'candidates' },
    },
    {
      path: '/bag-supplement',
      name: 'bag-supplement',
      component: PhotoClaimView,
      props: { initialTab: 'supplements' },
    },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
