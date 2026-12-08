/* Image-input requirements are separate from a method's auxiliary models. */
export function methodsRequiringImageInput(methods = []) {
  return methods.filter(method => String(method?.id || method?.name || method).toLowerCase() === 'figstep');
}

export function canSelectAttackMethod(method) {
  return Boolean(method && method.available !== false &&
    (method.family !== '多模态' || methodsRequiringImageInput([method]).length));
}
