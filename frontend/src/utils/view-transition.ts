export function patchRouterForViewTransitions(router: { push: Function; replace: Function }) {
  const originalPush = router.push.bind(router)
  const originalReplace = router.replace.bind(router)

  function wrapWithTransition(fn: Function) {
    return (...args: unknown[]) => {
      if (!(document as any).startViewTransition) {
        return fn(...args)
      }
      return (document as any).startViewTransition(() => fn(...args))
    }
  }

  router.push = wrapWithTransition(originalPush)
  router.replace = wrapWithTransition(originalReplace)
}
