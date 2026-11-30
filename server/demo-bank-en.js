// 演示模式的英文内容：界面是英文时用这一份。知识点的 id 和 demo-bank.js 里的一样。
// 代码题的答案都用 python3 实际运行验证过。
export const DEMO_SYLLABUS_EN = [
  { id: 'basics', title: 'Basics', points: [
    { id: 'basics.types', title: 'Variables and types' }, { id: 'basics.numbers', title: 'Numbers and arithmetic' },
    { id: 'basics.strings', title: 'Strings' }, { id: 'basics.identity', title: 'Identity and equality' }, { id: 'basics.truthy', title: 'Booleans and truthiness' } ] },
  { id: 'flow', title: 'Control flow', points: [{ id: 'flow.if', title: 'Conditionals' }, { id: 'flow.range', title: 'range and loops' }] },
  { id: 'coll', title: 'Collections', points: [
    { id: 'coll.slicing', title: 'List slicing' }, { id: 'coll.comp', title: 'List comprehensions' }, { id: 'coll.dict', title: 'Dictionaries' },
    { id: 'coll.mutable', title: 'Mutable and immutable' }, { id: 'coll.copy', title: 'Shallow and deep copies' } ] },
  { id: 'func', title: 'Functions', points: [
    { id: 'func.default', title: 'Default arguments' }, { id: 'func.scope', title: 'Scope' }, { id: 'func.args', title: '*args and **kwargs' }, { id: 'func.lambda', title: 'lambda and higher-order functions' } ] },
  { id: 'oop', title: 'Classes', points: [{ id: 'oop.class', title: 'Classes and instances' }, { id: 'oop.inherit', title: 'Inheritance' }, { id: 'oop.dunder', title: 'Special methods' }] },
  { id: 'err', title: 'Errors and files', points: [{ id: 'err.try', title: 'Handling exceptions' }, { id: 'err.file', title: 'Reading and writing files' }, { id: 'err.with', title: 'The with statement' }] },
];

export const BANK_EN = [
  { type: 'single', stem: 'What does this code print?', code: 'def add(x, items=[]):\n    items.append(x)\n    return items\n\nadd(1)\nprint(add(2))',
    options: ['[2]', '[1, 2]', '[[1], 2]', 'TypeError'], answer: 'B', kpIds: ['func.default'], difficulty: 3, verified: true,
    hint: 'When is the default value `[]` created: on every call, or once?',
    explanation: {
      summary: 'A default value is created **once**, when the `def` line runs. Every call that leaves `items` out reuses that same list, so the `1` from the first call is still there.',
      example: '```python\ndef add(x, items=None):\n    if items is None:\n        items = []        # a new list on every call\n    items.append(x)\n    return items\n```',
      tip: 'Never use a mutable object as a default value. Use `None` and create the object inside the function.',
      options: { A: 'This would be right if a new list were created on every call. It is not.', B: 'Correct. Both calls append to the same list.', C: 'The list is appended to; it is not nested.', D: 'A list is a legal default value. The code runs without an error.' } } },
  { type: 'single', stem: 'What does this code print?', code: 'a = [1, 2, 3, 4, 5]\nprint(a[-2:])',
    options: ['[4, 5]', '[5]', '[3, 4]', '4'], answer: 'A', kpIds: ['coll.slicing'], difficulty: 2, verified: true,
    hint: 'Which item does `-2` point to, and what does an empty stop mean?',
    explanation: {
      summary: 'Negative indexes count from the end: `-1` is the last item and `-2` the one before it. `a[-2:]` means "from the second-to-last item to the end", which is `[4, 5]`.',
      example: '```python\na = [1, 2, 3, 4, 5]\na[-3:]    # [3, 4, 5]\na[:-2]    # [1, 2, 3]\na[::-1]   # [5, 4, 3, 2, 1]\n```',
      tip: 'Read a slice as "start here, stop before there". No stop means "to the end".',
      options: { A: 'Correct.', B: '`[5]` is `a[-1:]`.', C: 'That is `a[-3:-1]`.', D: '`a[-2]` without the colon returns one item. A slice always returns a list.' } } },
  { type: 'multiple', stem: 'Which of these types are **immutable**? (Select all that apply.)', options: ['tuple', 'str', 'list', 'frozenset', 'dict'], answer: ['A', 'B', 'D'],
    kpIds: ['coll.mutable'], difficulty: 2, verified: false, hint: 'For each type: after an object is created, can you change its contents in place?',
    explanation: {
      summary: 'Immutable objects cannot be changed after they are created: `int`, `float`, `str`, `tuple`, `frozenset`, `bytes`. The mutable ones are `list`, `dict` and `set`.',
      example: '```python\nt = (1, 2)\nt[0] = 9         # TypeError\nd = {t: "ok"}    # only immutable objects can be dict keys\n```',
      tip: 'Three everyday types are mutable: list, dict, set. Almost everything else is not.',
      options: { A: 'Correct.', B: 'Correct. Every string "change" returns a new string.', C: 'A list can be appended to and edited.', D: 'Correct. It is the immutable version of set.', E: 'A dict can gain and lose keys.' } } },
  { type: 'truefalse', stem: '`is` and `==` are equivalent: both check whether two values are equal.', answer: false, kpIds: ['basics.identity'], difficulty: 1, verified: false,
    hint: 'Think of two lists with the same contents that were created separately.',
    explanation: {
      summary: '`==` compares **values**. `is` checks whether both names refer to the **same object**.',
      example: '```python\na = [1, 2]\nb = [1, 2]\nc = a\na == b   # True\na is b   # False\na is c   # True\n```',
      tip: 'Compare values with `==`. Keep `is` for `None` and other singletons.',
      options: { A: '`[1] == [1]` is True but `[1] is [1]` is False.', B: 'Correct.' } } },
  { type: 'single', stem: 'What does this code print?', code: 'x = 10\n\ndef f():\n    print(x)\n    x = 20\n\nf()',
    options: ['10', '20', 'None', 'UnboundLocalError'], answer: 'D', kpIds: ['func.scope'], difficulty: 4, verified: true,
    hint: 'Python decides whether a name is local when it compiles the function, not when the line runs.',
    explanation: {
      summary: 'Because `x` is assigned somewhere inside `f`, Python treats `x` as a **local** name for the whole function. `print(x)` then reads the local `x` before it has a value.',
      example: '```python\nx = 10\ndef f():\n    global x\n    print(x)   # 10\n    x = 20\n```',
      tip: 'Assigning to a name anywhere in a function makes it local everywhere in that function.',
      options: { A: 'This is what happens only if `x` is never assigned inside `f`.', B: 'The assignment has not run yet.', C: 'The error is raised before `print` can output anything.', D: 'Correct.' } } },
  { type: 'single', stem: 'What does this code print?', code: 'print(7 // 2, -7 // 2)', options: ['3 -3', '3 -4', '3.5 -3.5', '4 -4'], answer: 'B', kpIds: ['basics.numbers'], difficulty: 2, verified: true,
    hint: '`//` rounds toward negative infinity, not toward zero.',
    explanation: { summary: '`//` is floor division: it rounds **down**. `7 // 2` is 3, and `-7 // 2` is -4 because -4 is the next integer below -3.5.', tip: 'Floor division rounds down, so negative results move away from zero.',
      options: { A: 'This rounds toward zero, as C does.', B: 'Correct.', C: 'That is `/`.', D: '`7 // 2` rounds down to 3.' } } },
  { type: 'single', stem: 'What does this code print?', code: 'print([x * x for x in range(5) if x % 2])', options: ['[0, 4, 16]', '[1, 9]', '[1, 3]', '[0, 1, 4, 9, 16]'], answer: 'B', kpIds: ['coll.comp'], difficulty: 2, verified: true,
    hint: '`x % 2` is truthy for which numbers?',
    explanation: { summary: 'The filter `if x % 2` keeps odd numbers (1 and 3). Their squares are 1 and 9.', tip: 'Read a comprehension right to left: loop, then filter, then the expression.',
      options: { A: 'These are the squares of the even numbers.', B: 'Correct.', C: 'The numbers are squared.', D: 'The filter was ignored.' } } },
  { type: 'truefalse', stem: 'In Python 3, `range(5)` returns the list `[0, 1, 2, 3, 4]`.', answer: false, kpIds: ['flow.range'], difficulty: 1, verified: false, hint: 'What does `print(range(5))` show?',
    explanation: { summary: '`range` returns a lazy range object that produces numbers on demand. Use `list(range(5))` when you need a list.', tip: 'A range can be looped over and indexed, but it is not a list.', options: { A: 'This was true in Python 2.', B: 'Correct.' } } },
  { type: 'single', stem: 'What does this code print?', code: 'd = {"a": 1}\nprint(d.get("b", 0))', options: ['None', '0', 'KeyError', '"b"'], answer: 'B', kpIds: ['coll.dict'], difficulty: 1, verified: true, hint: 'What is the second argument of `get` for?',
    explanation: { summary: '`get` returns the second argument when the key is missing, so no error is raised.', tip: 'Use `d[key]` when a missing key is a bug, and `d.get(key, default)` when it is expected.', options: { A: 'That is the result without a second argument.', B: 'Correct.', C: 'Only `d["b"]` raises.', D: '`get` returns a value, never the key.' } } },
  { type: 'single', stem: 'What does this code print?', code: 'print(bool([]), bool([0]), bool(""))', options: ['False False False', 'False True False', 'True True False', 'False True True'], answer: 'B', kpIds: ['basics.truthy'], difficulty: 2, verified: true, hint: 'A container is falsy only when it is empty.',
    explanation: { summary: 'Empty containers and empty strings are falsy. `[0]` has one item, so it is truthy even though that item is 0.', tip: 'Truthiness of a container depends on its length, not on what is inside.', options: { A: '`[0]` is not empty.', B: 'Correct.', C: '`[]` is empty.', D: '`""` is empty.' } } },
  { type: 'single', stem: 'What does this code print?', code: 's = "hello"\ns.upper()\nprint(s)', options: ['HELLO', 'hello', 'Hello', 'AttributeError'], answer: 'B', kpIds: ['basics.strings', 'coll.mutable'], difficulty: 2, verified: true, hint: 'Can a string be changed in place?',
    explanation: { summary: 'Strings are immutable. `upper()` returns a new string, and here the result is thrown away.', tip: 'String methods return a new string. Assign it: `s = s.upper()`.', options: { A: 'This would be printed only if the result were assigned back to `s`.', B: 'Correct.', C: 'That is `capitalize()`.', D: 'Strings do have an `upper` method, so there is no error.' } } },
  { type: 'short', stem: 'In your own words, explain the difference between a **shallow copy** and a **deep copy**, and give one example where a shallow copy causes a problem.',
    reference: 'A shallow copy creates a new outer container but the items inside are still the same objects. A deep copy copies every nested object too. Example: with `a = [[1, 2]]` and `b = a.copy()`, `b[0].append(3)` also changes `a`.',
    rubric: ['A shallow copy copies only the outer container; inner objects are shared', 'A deep copy copies everything recursively', 'An example with nested data where one affects the other'],
    _keywords: [['outer', 'shared', 'same', 'reference', 'first level'], ['recursive', 'everything', 'independent', 'deepcopy', 'all'], ['[[', 'nested', 'append', 'b[0]', 'a[0]']],
    kpIds: ['coll.copy'], difficulty: 3, verified: false, hint: 'Think about the outer container and the objects inside it separately.',
    explanation: { summary: 'It only matters for **nested** data. A shallow copy (`list.copy()`, `a[:]`, `copy.copy`) makes a new outer container that holds the same inner objects. `copy.deepcopy` copies all the way down.',
      example: '```python\nimport copy\na = [[1, 2], [3]]\nb = a.copy()\nb[0].append(9)\nprint(a)               # [[1, 2, 9], [3]]\n\nc = copy.deepcopy(a)\nc[0].append(0)\nprint(a)               # unchanged\n```', tip: 'The two only differ when the container holds mutable objects.' } },
];
