export default defineNuxtPlugin(nuxtApp => {
  // 1. JS 同步错误
  window.onerror = function (msg, url, line, col, err) {
    console.error('JS错误:', msg, err)
  }

  // 2. 资源加载错误
  window.addEventListener(
    'error',
    e => {
      if (e.target !== window) {
        console.error('资源加载错误:', (e?.target as any)?.src)
      }
    },
    true
  )

  // 3. vue错误
  nuxtApp.vueApp.config.errorHandler = (err, instance, info) => {
    console.error('Vue错误:', err, info)
  }
})
