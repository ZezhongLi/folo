// 演示模式用的 Python 题库（答案都用 python3 实际运行验证过）。
export const BANK = [
  {
    "type": "single",
    "stem": "以下代码输出什么？",
    "code": "a = [1, 2, 3, 4, 5]\nprint(a[-2:])",
    "options": [
      "[4, 5]",
      "[5]",
      "[3, 4]",
      "4"
    ],
    "answer": "A",
    "kpIds": [
      "coll.slicing"
    ],
    "difficulty": 2,
    "explanation": {
      "summary": "负数索引从末尾数起：`-1` 是最后一个，`-2` 是倒数第二个。`a[-2:]` 表示「从倒数第二个一直取到末尾」，结果是 `[4, 5]`。",
      "example": "```python\na = [1, 2, 3, 4, 5]\na[-3:]    # [3, 4, 5]\na[:-2]    # [1, 2, 3]   去掉最后两个\na[::-1]   # [5, 4, 3, 2, 1]   反转\n```",
      "tip": "把切片记成「从 start 开始，到 stop 之前停下」，省略 stop 就是一直到末尾。",
      "options": {
        "A": "正确。从索引 -2（值为 4）开始，省略 stop 表示一直取到末尾。",
        "B": "把 `-2:` 理解成了「只取最后一个」。`[5]` 是 `a[-1:]` 的结果。",
        "C": "这是 `a[-3:-1]` 的结果。省略 stop 时会取到末尾，包含最后一个元素。",
        "D": "`a[-2]`（不带冒号）才返回单个元素 4；带冒号的切片总是返回列表。"
      }
    },
    "hint": "先想清楚 `-2` 指向哪个元素，再想想冒号后面什么都不写意味着什么。",
    "verified": true
  },
  {
    "type": "single",
    "stem": "以下代码输出什么？",
    "code": "def add(x, items=[]):\n    items.append(x)\n    return items\n\nadd(1)\nprint(add(2))",
    "options": [
      "[2]",
      "[1, 2]",
      "[[1], 2]",
      "TypeError"
    ],
    "answer": "B",
    "kpIds": [
      "func.default"
    ],
    "difficulty": 3,
    "explanation": {
      "summary": "默认参数的值在**函数定义时只计算一次**。`items=[]` 创建的那个列表会被之后所有调用共享，所以第一次 `add(1)` 放进去的 1 在第二次调用时还在。",
      "example": "正确写法是用 `None` 作为默认值：\n\n```python\ndef add(x, items=None):\n    if items is None:\n        items = []\n    items.append(x)\n    return items\n```",
      "tip": "可变对象（list、dict、set）不要直接当默认值，用 `None` 代替。",
      "options": {
        "A": "以为每次调用都会得到一个新的空列表——这是 Python 最常见的坑之一。",
        "B": "正确。两次调用共用同一个默认列表。",
        "C": "`append` 只是把元素加进列表，不会产生嵌套。",
        "D": "代码完全合法，不会报错，这正是这个坑隐蔽的原因。"
      }
    },
    "hint": "想一想：`items=[]` 这个空列表是在什么时候被创建的？创建了几次？",
    "verified": true
  },
  {
    "type": "single",
    "stem": "以下代码运行结果是什么？",
    "code": "x = 10\n\ndef f():\n    x += 1\n    return x\n\nprint(f())",
    "options": [
      "11",
      "10",
      "UnboundLocalError",
      "NameError"
    ],
    "answer": "C",
    "kpIds": [
      "func.scope"
    ],
    "difficulty": 4,
    "explanation": {
      "summary": "函数里只要出现对 `x` 的赋值（`x += 1` 也算），Python 就会把 `x` 当作**局部变量**。执行 `x += 1` 时要先读取局部的 `x`，但它还没被赋值，于是抛出 `UnboundLocalError`。",
      "example": "```python\nx = 10\n\ndef f():\n    global x   # 声明使用全局变量\n    x += 1\n    return x\n\nprint(f())     # 11\n```",
      "tip": "函数里给变量赋值，它就是局部变量；要改全局变量需要 `global`。",
      "options": {
        "A": "需要在函数里写 `global x` 声明之后，才会修改全局的 x 并得到 11。",
        "B": "函数根本没执行到 return，在 `x += 1` 这一行就报错了。",
        "C": "正确。",
        "D": "非常接近！`UnboundLocalError` 正是 `NameError` 的子类，但实际报出的具体类型是 `UnboundLocalError`。"
      }
    },
    "hint": "Python 判断一个名字是局部还是全局，看的是函数体里有没有对它赋值。",
    "verified": true
  },
  {
    "type": "multiple",
    "stem": "下列哪些是**不可变**类型？（多选）",
    "options": [
      "tuple",
      "str",
      "list",
      "frozenset",
      "dict"
    ],
    "answer": [
      "A",
      "B",
      "D"
    ],
    "kpIds": [
      "coll.mutable"
    ],
    "difficulty": 2,
    "explanation": {
      "summary": "不可变类型创建后内容不能修改：`int`、`float`、`str`、`tuple`、`frozenset`、`bytes`。可变类型：`list`、`dict`、`set`。",
      "example": "```python\nt = (1, 2)\nt[0] = 9         # TypeError\nd = {t: \"ok\"}    # 不可变对象才能作字典的键\n```",
      "tip": "可变的只有三个常用类型：list、dict、set，其余基本都是不可变的。",
      "options": {
        "A": "正确。tuple 一旦创建，不能增删改元素。",
        "B": "正确。字符串的任何「修改」操作都会返回一个新字符串。",
        "C": "list 可以 append、修改元素，是可变的。",
        "D": "正确。frozenset 是不可变版本的 set，可以作为字典的键。",
        "E": "dict 可以随意增删键值对，是可变的。"
      }
    },
    "hint": "逐个想：这个类型的对象创建之后，能不能原地修改它的内容？",
    "verified": false
  },
  {
    "type": "single",
    "stem": "以下代码输出什么？",
    "code": "print(type(3/2), 7//2)",
    "options": [
      "<class 'float'> 3",
      "<class 'int'> 3",
      "<class 'float'> 3.5",
      "<class 'int'> 3.5"
    ],
    "answer": "A",
    "kpIds": [
      "basics.numbers"
    ],
    "difficulty": 2,
    "explanation": {
      "summary": "Python 3 中 `/` 总是真除法，结果为 float（3/2 = 1.5）；`//` 是向下取整除法，两个 int 相除结果仍是 int（7//2 = 3）。",
      "example": "```python\n-7 // 2     # -4  向下取整，不是 -3\n7.0 // 2    # 3.0 有 float 参与，结果是 float\n```",
      "tip": "`/` 永远得到 float；`//` 是向下取整（注意负数）。",
      "options": {
        "A": "正确。",
        "B": "这是 Python 2 的行为。Python 3 里 `/` 总是返回 float。",
        "C": "`//` 会向下取整，不会得到 3.5。",
        "D": "两处都反了：`/` 得到 float，`//` 作用于 int 得到 int。"
      }
    },
    "hint": "分别想 `/` 和 `//` 两个运算符的含义。",
    "verified": true
  },
  {
    "type": "short",
    "stem": "用自己的话解释**浅拷贝**和**深拷贝**的区别，并举一个浅拷贝会出问题的例子。",
    "reference": "浅拷贝只复制最外层容器，内部的子对象仍然是共享的引用；深拷贝会递归复制所有子对象，得到完全独立的副本。例如 `a = [[1, 2]]`，`b = a.copy()` 后执行 `b[0].append(3)`，`a` 也会变成 `[[1, 2, 3]]`。",
    "rubric": [
      "浅拷贝只复制外层，内部对象仍然共享",
      "深拷贝递归复制，完全独立",
      "给出嵌套结构下互相影响的例子"
    ],
    "_keywords": [
      [
        "外层",
        "引用",
        "共享",
        "同一个",
        "第一层"
      ],
      [
        "递归",
        "完全",
        "独立",
        "deepcopy",
        "所有"
      ],
      [
        "[[",
        "嵌套",
        "append",
        "b[0]",
        "a[0]"
      ]
    ],
    "kpIds": [
      "coll.copy"
    ],
    "difficulty": 3,
    "explanation": {
      "summary": "关键在于**嵌套对象**。浅拷贝（`list.copy()`、`a[:]`、`copy.copy`）只新建外层容器，里面的元素还是原来那些对象；深拷贝（`copy.deepcopy`）会一层层复制到底。",
      "example": "```python\nimport copy\na = [[1, 2], [3]]\nb = a.copy()           # 浅拷贝\nb[0].append(9)\nprint(a)               # [[1, 2, 9], [3]]  a 也变了\n\nc = copy.deepcopy(a)\nc[0].append(0)\nprint(a)               # 不受影响\n```",
      "tip": "只有当容器里装着可变对象时，深浅拷贝才有区别。"
    },
    "hint": "从「外层容器」和「里面装的对象」两个层面去想。",
    "verified": false
  },
  {
    "type": "single",
    "stem": "以下代码输出什么？",
    "code": "print([x * x for x in range(5) if x % 2])",
    "options": [
      "[0, 4, 16]",
      "[1, 9]",
      "[1, 9, 25]",
      "[0, 1, 4, 9, 16]"
    ],
    "answer": "B",
    "kpIds": [
      "coll.comp"
    ],
    "difficulty": 2,
    "explanation": {
      "summary": "`if x % 2` 只保留 `x % 2` 不为 0 的元素，也就是奇数 1 和 3；平方后得到 `[1, 9]`。`range(5)` 是 0~4，不包含 5。",
      "example": "```python\n[x for x in range(10) if x % 3 == 0]   # [0, 3, 6, 9]\n[x if x > 0 else 0 for x in [-1, 2]]    # [0, 2]  注意 if/else 位置不同\n```",
      "tip": "推导式末尾的 if 是过滤；写在前面的 `a if c else b` 是取值。",
      "options": {
        "A": "这是偶数的平方。`x % 2` 为真表示余数为 1，也就是奇数。",
        "B": "正确。",
        "C": "`range(5)` 不包含 5，所以不会有 25。",
        "D": "忽略了末尾的 if 过滤条件。"
      }
    },
    "hint": "`x % 2` 在什么情况下为真？`range(5)` 包含哪些数？",
    "verified": true
  },
  {
    "type": "truefalse",
    "stem": "`is` 和 `==` 是等价的，都用来比较两个值是否相等。",
    "answer": false,
    "kpIds": [
      "basics.identity"
    ],
    "difficulty": 1,
    "explanation": {
      "summary": "`==` 比较**值**是否相等；`is` 比较两者是否是**同一个对象**。",
      "example": "```python\na = [1, 2]\nb = [1, 2]\nc = a\na == b   # True   值相同\na is b   # False  不是同一个对象\na is c   # True\n```",
      "tip": "比较值用 `==`；只有判断 None 等单例时才用 `is`。",
      "options": {
        "A": "两个内容相同的列表 `[1] == [1]` 为 True，但 `[1] is [1]` 为 False。",
        "B": "正确。判断 None 时用 `is None`，比较值时用 `==`。"
      }
    },
    "hint": "想想两个内容一样、但分别创建的列表。",
    "verified": false
  },
  {
    "type": "single",
    "stem": "以下代码运行结果是什么？",
    "code": "s = \"hello\"\ns[0] = \"H\"\nprint(s)",
    "options": [
      "Hello",
      "hello",
      "TypeError",
      "None"
    ],
    "answer": "C",
    "kpIds": [
      "basics.strings",
      "coll.mutable"
    ],
    "difficulty": 2,
    "explanation": {
      "summary": "字符串不可变，不能对某个位置赋值，会抛出 `TypeError: 'str' object does not support item assignment`。",
      "example": "```python\ns = \"hello\"\ns = \"H\" + s[1:]   # 生成新字符串\nprint(s)          # Hello\n```",
      "tip": "字符串的所有「修改」都是生成新字符串。",
      "options": {
        "A": "想得到 Hello 应写 `s = \"H\" + s[1:]` 或 `s.capitalize()`，生成新字符串。",
        "B": "赋值那一行就已经报错，print 不会执行。",
        "C": "正确。",
        "D": "不会静默失败返回 None，而是直接抛出异常。"
      }
    },
    "hint": "字符串是可变的还是不可变的？",
    "verified": true
  },
  {
    "type": "single",
    "stem": "以下代码输出什么？",
    "code": "d = {'a': 1}\nprint(d.get('b', 0) + d['a'])",
    "options": [
      "1",
      "KeyError",
      "None",
      "0"
    ],
    "answer": "A",
    "kpIds": [
      "coll.dict"
    ],
    "difficulty": 1,
    "explanation": {
      "summary": "`d.get('b', 0)` 在键不存在时返回默认值 0，不会报错；`d['a']` 是 1；相加得 1。",
      "example": "```python\nd = {}\nd.get('x')         # None\nd.get('x', [])     # []\nd.setdefault('x', 0)\n```",
      "tip": "不确定键是否存在时用 `get`，确定存在时用方括号。",
      "options": {
        "A": "正确。",
        "B": "只有 `d['b']`（方括号访问不存在的键）才会抛 KeyError，`get` 不会。",
        "C": "`get` 没给默认值时才返回 None；这里给了 0。而且 `None + 1` 会报 TypeError。",
        "D": "漏加了 `d['a']` 的值 1。"
      }
    },
    "hint": "`get` 的第二个参数是做什么用的？",
    "verified": true
  },
  {
    "type": "truefalse",
    "stem": "在 Python 3 中，`range(5)` 返回的是列表 `[0, 1, 2, 3, 4]`。",
    "answer": false,
    "kpIds": [
      "flow.range"
    ],
    "difficulty": 1,
    "explanation": {
      "summary": "Python 3 的 `range` 返回一个惰性的 range 对象，按需生成数字，不会一次性占用整个列表的内存。需要列表时写 `list(range(5))`。",
      "example": "```python\nr = range(5)\nprint(r)          # range(0, 5)\nprint(list(r))    # [0, 1, 2, 3, 4]\n```",
      "tip": "range 是惰性序列，可以迭代、索引，但不是 list。",
      "options": {
        "A": "这是 Python 2 的行为。",
        "B": "正确。"
      }
    },
    "hint": "试着想想 `print(range(5))` 会打印什么。",
    "verified": false
  },
  {
    "type": "single",
    "stem": "以下代码输出什么？",
    "code": "print(bool([]), bool([0]))",
    "options": [
      "False False",
      "False True",
      "True True",
      "True False"
    ],
    "answer": "B",
    "kpIds": [
      "basics.truthy"
    ],
    "difficulty": 2,
    "explanation": {
      "summary": "空容器为假；只要容器里有元素就为真——哪怕元素本身是假值 0。`[0]` 有一个元素，所以为真。",
      "example": "```python\nif items:          # 推荐：判断列表非空\n    ...\nbool(\"\"), bool(\" \")   # False True\n```",
      "tip": "容器的真值只看「是否为空」。",
      "options": {
        "A": "`[0]` 不是空列表。容器的真值只看是否为空，不看里面的元素。",
        "B": "正确。",
        "C": "空列表 `[]` 为假。",
        "D": "两个都反了。"
      }
    },
    "hint": "容器的真值是由什么决定的？",
    "verified": true
  }
];

export const DEMO_SYLLABUS = [
  {
    "id": "basics",
    "title": "基础语法",
    "points": [
      {
        "id": "basics.types",
        "title": "变量与类型"
      },
      {
        "id": "basics.numbers",
        "title": "数值运算"
      },
      {
        "id": "basics.strings",
        "title": "字符串"
      },
      {
        "id": "basics.identity",
        "title": "身份与相等"
      },
      {
        "id": "basics.truthy",
        "title": "布尔与真值"
      }
    ]
  },
  {
    "id": "flow",
    "title": "控制流",
    "points": [
      {
        "id": "flow.if",
        "title": "条件判断"
      },
      {
        "id": "flow.range",
        "title": "range 与循环"
      }
    ]
  },
  {
    "id": "coll",
    "title": "容器类型",
    "points": [
      {
        "id": "coll.slicing",
        "title": "列表切片"
      },
      {
        "id": "coll.comp",
        "title": "列表推导式"
      },
      {
        "id": "coll.dict",
        "title": "字典"
      },
      {
        "id": "coll.mutable",
        "title": "可变与不可变"
      },
      {
        "id": "coll.copy",
        "title": "深浅拷贝"
      }
    ]
  },
  {
    "id": "func",
    "title": "函数",
    "points": [
      {
        "id": "func.default",
        "title": "默认参数"
      },
      {
        "id": "func.scope",
        "title": "作用域"
      },
      {
        "id": "func.args",
        "title": "*args 与 **kwargs"
      },
      {
        "id": "func.lambda",
        "title": "lambda 与高阶函数"
      }
    ]
  },
  {
    "id": "oop",
    "title": "面向对象",
    "points": [
      {
        "id": "oop.class",
        "title": "类与实例"
      },
      {
        "id": "oop.inherit",
        "title": "继承"
      },
      {
        "id": "oop.dunder",
        "title": "魔术方法"
      }
    ]
  },
  {
    "id": "err",
    "title": "异常与文件",
    "points": [
      {
        "id": "err.try",
        "title": "异常处理"
      },
      {
        "id": "err.file",
        "title": "文件读写"
      },
      {
        "id": "err.with",
        "title": "with 语句"
      }
    ]
  }
];
