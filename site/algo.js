/* ==========================================================================
   数据结构算法单步可视化引擎（纯原生 JS + SVG，零依赖）
   支持：1. 经典排序（快排/直插/希尔/堆排/归并/冒泡）
         2. KMP 字符串匹配（含严蔚敏 1-indexed next / nextval 表）
         3. Dijkstra 最短路径（SVG 有向带权图 + dist/path 状态表）
         4. 二叉树遍历（先序/中序/后序/层次 + 栈/队列实时视图）
   ========================================================================== */

window.AlgoViz = (function () {
  let timer = null;
  let state = {
    tab: 'sort',
    speed: 650,
    stepIdx: 0,
    steps: [],
    // sort
    sortType: 'quick',
    sortInput: '49, 38, 65, 97, 76, 13, 27, 49',
    // kmp
    kmpText: 'ababaabaabcac',
    kmpPattern: 'abaabcac',
    kmpUseNextVal: false,
    // dijkstra
    dijkstraPresetIdx: 0,
    dijkstraStart: 0,
    // tree
    treePresetIdx: 0,
    treeOrder: 'preorder',
    conceptOpen: true
  };

  function stopTimer() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function getPresets() {
    const d = (window.REVIEW_DATA && window.REVIEW_DATA.algoPresets) || {};
    return {
      sort: d.sort || [
        { name: '经典教材样例 (49,38,65...)', data: '49, 38, 65, 97, 76, 13, 27, 49' },
        { name: '逆序最坏样例', data: '80, 70, 60, 50, 40, 30, 20' },
        { name: '近乎有序样例', data: '12, 25, 19, 34, 48, 41, 60' }
      ],
      kmp: d.kmp || [
        { name: '严蔚敏经典串 abaabcac', text: 'ababaabaabcac', pattern: 'abaabcac' },
        { name: '高频易错串 aaaab', text: 'aaabaaaabaaab', pattern: 'aaaab' },
        { name: '周期前缀串 ababaaababaa', text: 'ababaababaaababaa', pattern: 'ababaaababaa' }
      ],
      dijkstra: d.dijkstra || [
        {
          name: '经典有向带权图 (V0~V5)',
          nodes: [
            { id: 0, label: 'V0', x: 70, y: 145 },
            { id: 1, label: 'V1', x: 205, y: 55 },
            { id: 2, label: 'V2', x: 205, y: 235 },
            { id: 3, label: 'V3', x: 365, y: 55 },
            { id: 4, label: 'V4', x: 365, y: 235 },
            { id: 5, label: 'V5', x: 495, y: 145 }
          ],
          edges: [
            { u: 0, v: 1, w: 10 }, { u: 0, v: 2, w: 5 },
            { u: 1, v: 3, w: 1 },  { u: 1, v: 2, w: 2 },
            { u: 2, v: 1, w: 3 },  { u: 2, v: 3, w: 9 }, { u: 2, v: 4, w: 2 },
            { u: 3, v: 5, w: 4 },  { u: 4, v: 3, w: 6 }, { u: 4, v: 5, w: 7 }
          ]
        }
      ],
      tree: d.tree || [
        {
          name: '标准教学二叉树 (A~G)',
          nodes: [
            { id: 'A', x: 260, y: 42, left: 'B', right: 'C' },
            { id: 'B', x: 145, y: 120, left: 'D', right: 'E' },
            { id: 'C', x: 375, y: 120, left: 'F', right: 'G' },
            { id: 'D', x: 85, y: 205, left: null, right: null },
            { id: 'E', x: 205, y: 205, left: null, right: null },
            { id: 'F', x: 315, y: 205, left: null, right: null },
            { id: 'G', x: 435, y: 205, left: null, right: null }
          ],
          root: 'A'
        }
      ]
    };
  }

  /* ========================= 1. 排序步骤生成器 ========================= */
  const SORT_CODE = {
    quick: [
      'int Partition(int A[], int low, int high) {',
      '  int pivot = A[low]; // 取首元素作枢轴',
      '  while (low < high) {',
      '    while (low < high && A[high] >= pivot) --high;',
      '    A[low] = A[high]; // 小于枢轴移至左端',
      '    while (low < high && A[low] <= pivot) ++low;',
      '    A[high] = A[low]; // 大于枢轴移至右端',
      '  }',
      '  A[low] = pivot; // 枢轴归位',
      '  return low;',
      '}'
    ],
    insert: [
      'void InsertSort(int A[], int n) {',
      '  for (int i = 1; i < n; i++) {',
      '    int key = A[i], j = i - 1;',
      '    while (j >= 0 && A[j] > key) {',
      '      A[j + 1] = A[j]; // 元素后移',
      '      j--;',
      '    }',
      '    A[j + 1] = key; // 插入有序区',
      '  }',
      '}'
    ],
    shell: [
      'void ShellSort(int A[], int n) {',
      '  for (int dk = n/2; dk >= 1; dk /= 2) {',
      '    for (int i = dk; i < n; i++) {',
      '      int key = A[i], j = i - dk;',
      '      while (j >= 0 && A[j] > key) {',
      '        A[j + dk] = A[j]; j -= dk;',
      '      }',
      '      A[j + dk] = key;',
      '    } // 完成一趟增量 dk 排序',
      '  }',
      '}'
    ],
    heap: [
      'void HeapSort(int A[], int n) {',
      '  // 1. 从最后一个非叶结点 n/2-1 向上建大根堆',
      '  for (int i = n/2 - 1; i >= 0; i--) HeapAdjust(A, i, n);',
      '  // 2. 堆顶与末尾交换并重新调整剩余元素',
      '  for (int end = n - 1; end > 0; end--) {',
      '    swap(A[0], A[end]); // 最大值归位到末尾',
      '    HeapAdjust(A, 0, end); // 向下筛选恢复大根堆',
      '  }',
      '}'
    ],
    merge: [
      'void MergeSort(int A[], int l, int r) {',
      '  if (l >= r) return;',
      '  int mid = (l + r) / 2;',
      '  MergeSort(A, l, mid); MergeSort(A, mid+1, r);',
      '  // 合并两个有序子区间 [l..mid] 与 [mid+1..r]',
      '  while (i <= mid && j <= r) pick smaller into B[];',
      '  copy B[l..r] back to A[l..r];',
      '}'
    ],
    bubble: [
      'void BubbleSort(int A[], int n) {',
      '  for (int i = 0; i < n - 1; i++) {',
      '    bool swapped = false;',
      '    for (int j = 0; j < n - 1 - i; j++) {',
      '      if (A[j] > A[j + 1]) { swap(A[j], A[j + 1]); swapped = true; }',
      '    }',
      '    if (!swapped) break; // 本趟无交换，提前结束',
      '  }',
      '}'
    ]
  };

  function buildSortSteps(type, rawInput) {
    const arr = rawInput
      .split(/[\s,，]+/)
      .map(Number)
      .filter((x) => !Number.isNaN(x))
      .slice(0, 14);
    if (arr.length < 2) return [];

    const a = arr.slice();
    const steps = [];
    const sortedSet = new Set();
    const passes = [];
    let comps = 0;
    let swaps = 0;

    function push(line, msg, highlight = {}, tags = {}) {
      const states = a.map((_, idx) => {
        if (highlight[idx]) return highlight[idx];
        if (sortedSet.has(idx)) return 'sorted';
        return 'normal';
      });
      steps.push({
        arr: a.slice(),
        states,
        tags: { ...tags },
        line,
        msg,
        comps,
        swaps,
        passes: passes.slice()
      });
    }

    push(0, `初始序列：[${a.join(', ')}]，准备开始排序。`);

    if (type === 'quick') {
      let passNo = 0;
      function qs(l, r) {
        if (l > r) return;
        if (l === r) {
          sortedSet.add(l);
          push(8, `子区间仅剩 1 个元素 A[${l}]=${a[l]}，直接归位。`, { [l]: 'sorted' });
          return;
        }
        let low = l, high = r;
        const pivot = a[low];
        push(1, `划分区间 [${l}..${r}]，取 A[${low}]=${pivot} 作枢轴 pivot。`, { [low]: 'pivot' }, { [low]: 'low/p', [high]: 'high' });
        while (low < high) {
          while (low < high) {
            comps++;
            push(3, `右指针比较：A[${high}]=${a[high]} 与 pivot=${pivot}`, { [low]: 'pivot', [high]: 'comparing' }, { [low]: 'low', [high]: 'high' });
            if (a[high] >= pivot) high--;
            else break;
          }
          if (low < high) {
            a[low] = a[high];
            swaps++;
            push(4, `A[${high}]=${a[high]} < pivot，填坑至 A[${low}]。`, { [low]: 'swapping', [high]: 'swapping' }, { [low]: 'low', [high]: 'high' });
          }
          while (low < high) {
            comps++;
            push(5, `左指针比较：A[${low}]=${a[low]} 与 pivot=${pivot}`, { [low]: 'comparing', [high]: 'pivot' }, { [low]: 'low', [high]: 'high' });
            if (a[low] <= pivot) low++;
            else break;
          }
          if (low < high) {
            a[high] = a[low];
            swaps++;
            push(6, `A[${low}]=${a[low]} > pivot，填坑至 A[${high}]。`, { [low]: 'swapping', [high]: 'swapping' }, { [low]: 'low', [high]: 'high' });
          }
        }
        a[low] = pivot;
        sortedSet.add(low);
        passNo++;
        passes.push(`第 ${passNo} 次划分(枢轴 ${pivot} 归位下标 ${low})：[${a.join(', ')}]`);
        push(8, `枢轴 ${pivot} 最终归位到下标 ${low}！左侧 ≤ ${pivot}，右侧 ≥ ${pivot}。`, { [low]: 'sorted' }, { [low]: '归位' });
        qs(l, low - 1);
        qs(low + 1, r);
      }
      qs(0, a.length - 1);
    } else if (type === 'insert') {
      sortedSet.add(0);
      for (let i = 1; i < a.length; i++) {
        const key = a[i];
        let j = i - 1;
        push(2, `第 ${i} 趟：取出待插元素 key = A[${i}] = ${key}。`, { [i]: 'pivot' }, { [i]: 'key' });
        while (j >= 0) {
          comps++;
          push(3, `比较有序区 A[${j}]=${a[j]} 与 key=${key}。`, { [j]: 'comparing', [j + 1]: 'pivot' }, { [j]: 'j', [j + 1]: '空位' });
          if (a[j] > key) {
            a[j + 1] = a[j];
            swaps++;
            push(4, `A[${j}]=${a[j]} > ${key}，后移到下标 ${j + 1}。`, { [j + 1]: 'swapping' }, { [j]: 'j' });
            j--;
          } else break;
        }
        a[j + 1] = key;
        sortedSet.add(i);
        passes.push(`第 ${i} 趟 (插入 ${key})：[${a.join(', ')}]`);
        push(7, `将 key=${key} 插入下标 ${j + 1}，前 ${i + 1} 个元素已有序。`, { [j + 1]: 'sorted' });
      }
    } else if (type === 'shell') {
      let passNo = 0;
      for (let dk = Math.floor(a.length / 2); dk >= 1; dk = Math.floor(dk / 2)) {
        push(1, `开始增量 dk = ${dk} 的希尔分组插入排序。`);
        for (let i = dk; i < a.length; i++) {
          const key = a[i];
          let j = i - dk;
          push(3, `dk=${dk}：考察 A[${i}]=${key} 与同组前驱 A[${j}]=${a[j]}。`, { [i]: 'pivot', [j]: 'comparing' }, { [i]: 'i', [j]: 'j' });
          while (j >= 0) {
            comps++;
            if (a[j] > key) {
              a[j + dk] = a[j];
              swaps++;
              push(5, `A[${j}]=${a[j]} > ${key}，同组后移步长 ${dk}。`, { [j + dk]: 'swapping', [j]: 'comparing' }, { [j]: 'j', [j + dk]: 'j+dk' });
              j -= dk;
            } else break;
          }
          a[j + dk] = key;
          push(7, `将 ${key} 放回位置 ${j + dk}。`, { [j + dk]: 'pivot' });
        }
        passNo++;
        passes.push(`第 ${passNo} 趟 (dk=${dk})：[${a.join(', ')}]`);
        push(8, `增量 dk=${dk} 排序结束：[${a.join(', ')}]。`);
      }
      a.forEach((_, idx) => sortedSet.add(idx));
    } else if (type === 'heap') {
      const n = a.length;
      function adjust(root, size, phaseLabel) {
        let cur = root;
        while (true) {
          let largest = cur;
          const l = 2 * cur + 1;
          const r = 2 * cur + 2;
          if (l < size) {
            comps++;
            if (a[l] > a[largest]) largest = l;
          }
          if (r < size) {
            comps++;
            if (a[r] > a[largest]) largest = r;
          }
          if (largest !== cur) {
            push(6, `${phaseLabel}：节点 A[${cur}]=${a[cur]} 小于较大子结点 A[${largest}]=${a[largest]}，交换下滤。`, { [cur]: 'comparing', [largest]: 'swapping' }, { [cur]: '父', [largest]: '大子' });
            [a[cur], a[largest]] = [a[largest], a[cur]];
            swaps++;
            cur = largest;
          } else {
            break;
          }
        }
      }
      for (let i = Math.floor(n / 2) - 1; i >= 0; i--) {
        adjust(i, n, '初建大根堆');
      }
      passes.push(`初建大根堆完成：[${a.join(', ')}]`);
      push(2, `初建大根堆完成！堆顶 A[0]=${a[0]} 为全局最大值。`, { 0: 'pivot' }, { 0: '堆顶' });
      for (let end = n - 1; end > 0; end--) {
        push(5, `将堆顶最大值 A[0]=${a[0]} 与末尾 A[${end}]=${a[end]} 交换。`, { 0: 'swapping', [end]: 'swapping' }, { 0: '堆顶', [end]: 'end' });
        [a[0], a[end]] = [a[end], a[0]];
        swaps++;
        sortedSet.add(end);
        adjust(0, end, '重新调堆');
        passes.push(`第 ${n - end} 趟 (${a[end]} 归位)：[${a.join(', ')}]`);
        push(6, `第 ${n - end} 趟完成，${a[end]} 固定在下标 ${end}，前 ${end} 个元素已恢复大根堆。`, { [end]: 'sorted' });
      }
      sortedSet.add(0);
    } else if (type === 'merge') {
      let mergeNo = 0;
      function ms(l, r) {
        if (l >= r) return;
        const mid = Math.floor((l + r) / 2);
        ms(l, mid);
        ms(mid + 1, r);
        const tmp = [];
        let i = l, j = mid + 1;
        push(4, `准备二路归并：[${l}..${mid}] 与 [${mid + 1}..${r}]。`, { [i]: 'comparing', [j]: 'comparing' }, { [i]: 'i', [j]: 'j' });
        while (i <= mid && j <= r) {
          comps++;
          push(5, `比较 A[${i}]=${a[i]} 与 A[${j}]=${a[j]}，取较小者入临时数组。`, { [i]: 'comparing', [j]: 'comparing' }, { [i]: 'i', [j]: 'j' });
          if (a[i] <= a[j]) tmp.push(a[i++]);
          else tmp.push(a[j++]);
        }
        while (i <= mid) tmp.push(a[i++]);
        while (j <= r) tmp.push(a[j++]);
        const hl = {};
        for (let k = 0; k < tmp.length; k++) {
          a[l + k] = tmp[k];
          hl[l + k] = 'swapping';
          swaps++;
        }
        mergeNo++;
        passes.push(`归并 [${l}..${r}] 后：[${a.join(', ')}]`);
        push(6, `区间 [${l}..${r}] 归并有序：[${tmp.join(', ')}]。`, hl);
      }
      ms(0, a.length - 1);
      a.forEach((_, idx) => sortedSet.add(idx));
    } else if (type === 'bubble') {
      const n = a.length;
      for (let i = 0; i < n - 1; i++) {
        let swapped = false;
        for (let j = 0; j < n - 1 - i; j++) {
          comps++;
          push(4, `第 ${i + 1} 趟：比较相邻元素 A[${j}]=${a[j]} 与 A[${j + 1}]=${a[j + 1]}。`, { [j]: 'comparing', [j + 1]: 'comparing' }, { [j]: 'j', [j + 1]: 'j+1' });
          if (a[j] > a[j + 1]) {
            [a[j], a[j + 1]] = [a[j + 1], a[j]];
            swaps++;
            swapped = true;
            push(4, `逆序交换！A[${j}] 与 A[${j + 1}] 互换。`, { [j]: 'swapping', [j + 1]: 'swapping' }, { [j]: 'j', [j + 1]: 'j+1' });
          }
        }
        sortedSet.add(n - 1 - i);
        passes.push(`第 ${i + 1} 趟：[${a.join(', ')}]`);
        push(6, `第 ${i + 1} 趟结束，${a[n - 1 - i]} 冒泡至末尾下标 ${n - 1 - i}。`, { [n - 1 - i]: 'sorted' });
        if (!swapped) {
          push(6, `本趟未发生任何交换，序列已有序，提前结束！`);
          break;
        }
      }
      a.forEach((_, idx) => sortedSet.add(idx));
    }

    push(0, `排序全部完成！最终结果：[${a.join(', ')}]，共比较 ${comps} 次、移动/交换 ${swaps} 次。`);
    return steps;
  }

  /* ========================= 2. KMP 步骤生成器 ========================= */
  const KMP_CODE = [
    '// 严蔚敏教材 1-indexed 口径：next[1] = 0',
    'int i = 1, j = 1;',
    'while (i <= S.len && j <= T.len) {',
    '  if (j == 0 || S[i] == T[j]) {',
    '    ++i; ++j; // 匹配成功或首字符失配后同步右移',
    '  } else {',
    '    j = next[j]; // 主串指针 i 不回溯，仅模式串 j 回退！',
    '  }',
    '}',
    'if (j > T.len) return i - T.len; // 匹配成功！'
  ];

  function computeNext1Based(pat) {
    const m = pat.length;
    const next = new Array(m + 1).fill(0);
    const nextval = new Array(m + 1).fill(0);
    next[1] = 0;
    let i = 1, j = 0;
    while (i < m) {
      if (j === 0 || pat[i - 1] === pat[j - 1]) {
        i++;
        j++;
        next[i] = j;
      } else {
        j = next[j];
      }
    }
    nextval[1] = 0;
    for (let k = 2; k <= m; k++) {
      if (pat[k - 1] === pat[next[k] - 1]) nextval[k] = nextval[next[k]];
      else nextval[k] = next[k];
    }
    return { next, nextval };
  }

  function buildKmpSteps(text, pat, useNextVal) {
    if (!text || !pat) return [];
    const { next, nextval } = computeNext1Based(pat);
    const table = useNextVal ? nextval : next;
    const tableName = useNextVal ? 'nextval' : 'next';
    const steps = [];
    let i = 1, j = 1, comps = 0;

    steps.push({
      i, j, status: 'init', line: 1, comps,
      next, nextval, foundAt: -1,
      msg: `初始化 i=1, j=1，当前使用 ${tableName}[] 数组进行匹配（严蔚敏 1-indexed）。`
    });

    let guard = 0;
    while (i <= text.length && j <= pat.length && guard < 200) {
      guard++;
      if (j === 0) {
        steps.push({
          i, j, status: 'shift0', line: 4, comps, next, nextval, foundAt: -1,
          msg: `j == 0，模式串已退无可退，i 与 j 同时加 1（i→${i + 1}, j→1）。`
        });
        i++;
        j++;
      } else {
        comps++;
        if (text[i - 1] === pat[j - 1]) {
          steps.push({
            i, j, status: 'match', line: 4, comps, next, nextval, foundAt: -1,
            msg: `第 ${comps} 次比较：S[${i}]='${text[i - 1]}' == T[${j}]='${pat[j - 1]}' 匹配成功！i, j 同步右移。`
          });
          i++;
          j++;
        } else {
          const nj = table[j];
          steps.push({
            i, j, status: 'mismatch', line: 6, comps, next, nextval, foundAt: -1,
            msg: `第 ${comps} 次比较：S[${i}]='${text[i - 1]}' ≠ T[${j}]='${pat[j - 1]}' 失配！主串 i=${i} 不回溯，j 回退为 ${tableName}[${j}] = ${nj}。`
          });
          j = nj;
        }
      }
    }

    if (j > pat.length) {
      const startPos = i - pat.length;
      steps.push({
        i, j, status: 'found', line: 9, comps, next, nextval, foundAt: startPos,
        msg: `匹配成功！模式串出现在主串第 ${startPos} 位（1-indexed），共比较 ${comps} 次。`
      });
    } else {
      steps.push({
        i, j, status: 'fail', line: 9, comps, next, nextval, foundAt: -1,
        msg: `主串扫描完毕，未找到模式串，共比较 ${comps} 次。`
      });
    }
    return steps;
  }

  /* ========================= 3. Dijkstra 步骤生成器 ========================= */
  const DIJKSTRA_CODE = [
    'dist[start] = 0; 其余 dist[v] = ∞; S = ∅;',
    'for (int round = 0; round < n; round++) {',
    '  u = 未在 S 中且 dist[u] 最小的顶点;',
    '  if (dist[u] == ∞) break;',
    '  将 u 加入已确定集合 S;',
    '  for (每条从 u 出发的边 u -> v，权值 w) {',
    '    if (v ∉ S && dist[u] + w < dist[v]) {',
    '      dist[v] = dist[u] + w; path[v] = u; // 松弛成功',
    '    }',
    '  }',
    '}'
  ];

  function buildDijkstraSteps(preset, startId) {
    const n = preset.nodes.length;
    const INF = 1e9;
    const dist = new Array(n).fill(INF);
    const path = new Array(n).fill(-1);
    const visited = new Array(n).fill(false);
    dist[startId] = 0;
    const steps = [];

    function snap(line, msg, currentU = -1, relaxEdge = null, updatedV = -1) {
      steps.push({
        dist: dist.slice(),
        path: path.slice(),
        visited: visited.slice(),
        currentU,
        relaxEdge,
        updatedV,
        line,
        msg
      });
    }

    const startLabel = preset.nodes[startId].label;
    snap(0, `初始化：起点 ${startLabel} 的 dist=0，其余顶点 dist=∞，集合 S = ∅。`, startId);

    for (let round = 0; round < n; round++) {
      let u = -1;
      for (let i = 0; i < n; i++) {
        if (!visited[i] && (u === -1 || dist[i] < dist[u])) u = i;
      }
      if (u === -1 || dist[u] >= INF) {
        snap(3, `剩余未访问顶点均不可达，算法结束。`);
        break;
      }
      visited[u] = true;
      snap(4, `第 ${round + 1} 轮：选出未确定集合中 dist 最小的顶点 ${preset.nodes[u].label}（dist=${dist[u]}），加入集合 S！`, u);

      const outs = preset.edges.filter((e) => e.u === u);
      for (const e of outs) {
        const v = e.v;
        if (visited[v]) continue;
        const cand = dist[u] + e.w;
        if (cand < dist[v]) {
          const oldStr = dist[v] >= INF ? '∞' : dist[v];
          dist[v] = cand;
          path[v] = u;
          snap(7, `松弛边 ${preset.nodes[u].label}→${preset.nodes[v].label}(w=${e.w})：${dist[u]}+${e.w}=${cand} < ${oldStr}，更新 dist[${preset.nodes[v].label}]=${cand}，前驱=${preset.nodes[u].label}。`, u, e, v);
        } else {
          snap(6, `检查边 ${preset.nodes[u].label}→${preset.nodes[v].label}(w=${e.w})：${dist[u]}+${e.w}=${cand} ≥ ${dist[v]}，不更新。`, u, e, -1);
        }
      }
    }

    snap(10, `Dijkstra 执行完成！右侧表格即为从 ${startLabel} 出发到各顶点的最终最短距离与前驱路径。`);
    return steps;
  }

  /* ========================= 4. 二叉树遍历步骤生成器 ========================= */
  const TREE_CODE = {
    preorder: [
      'void PreOrder(BiTree T) { // 根 -> 左 -> 右',
      '  if (T == NULL) return;',
      '  visit(T);            // ① 先访问当前根结点',
      '  PreOrder(T->lchild); // ② 递归遍历左子树',
      '  PreOrder(T->rchild); // ③ 递归遍历右子树',
      '}'
    ],
    inorder: [
      'void InOrder(BiTree T) { // 左 -> 根 -> 右',
      '  if (T == NULL) return;',
      '  InOrder(T->lchild);  // ① 先递归左子树',
      '  visit(T);            // ② 再访问当前根结点',
      '  InOrder(T->rchild);  // ③ 最后递归右子树',
      '}'
    ],
    postorder: [
      'void PostOrder(BiTree T) { // 左 -> 右 -> 根',
      '  if (T == NULL) return;',
      '  PostOrder(T->lchild); // ① 先递归左子树',
      '  PostOrder(T->rchild); // ② 再递归右子树',
      '  visit(T);             // ③ 最后访问根结点',
      '}'
    ],
    levelorder: [
      'void LevelOrder(BiTree root) { // 队列 BFS',
      '  Queue Q; Q.push(root);',
      '  while (!Q.empty()) {',
      '    Node p = Q.pop(); visit(p);',
      '    if (p->lchild) Q.push(p->lchild);',
      '    if (p->rchild) Q.push(p->rchild);',
      '  }',
      '}'
    ]
  };

  function buildTreeSteps(preset, order) {
    const map = {};
    preset.nodes.forEach((n) => (map[n.id] = n));
    const steps = [];
    const visited = [];
    const stackOrQueue = [];

    function snap(current, line, msg) {
      steps.push({
        current,
        visited: visited.slice(),
        aux: stackOrQueue.slice(),
        auxLabel: order === 'levelorder' ? '当前队列 Q' : '递归调用栈',
        line,
        msg
      });
    }

    if (order === 'levelorder') {
      stackOrQueue.push(preset.root);
      snap(preset.root, 1, `根结点 ${preset.root} 入队，开始层次遍历（BFS）。`);
      while (stackOrQueue.length > 0) {
        const cur = stackOrQueue.shift();
        visited.push(cur);
        snap(cur, 3, `队头 ${cur} 出队并访问！已输出：[${visited.join(' → ')}]。`);
        const node = map[cur];
        if (node.left) {
          stackOrQueue.push(node.left);
          snap(cur, 4, `${cur} 的左孩子 ${node.left} 入队。`);
        }
        if (node.right) {
          stackOrQueue.push(node.right);
          snap(cur, 5, `${cur} 的右孩子 ${node.right} 入队。`);
        }
      }
      snap(null, 7, `队列为空，层次遍历完成！序列：${visited.join(' ')}。`);
      return steps;
    }

    function dfs(id) {
      if (!id) return;
      const node = map[id];
      stackOrQueue.push(id);
      snap(id, 0, `进入结点 ${id} 的递归栈帧。`);

      if (order === 'preorder') {
        visited.push(id);
        snap(id, 2, `【先序】访问根结点 ${id}！已输出：[${visited.join(' → ')}]。`);
        if (node.left) { snap(id, 3, `准备递归 ${id} 的左孩子 ${node.left}。`); dfs(node.left); }
        if (node.right) { snap(id, 4, `准备递归 ${id} 的右孩子 ${node.right}。`); dfs(node.right); }
      } else if (order === 'inorder') {
        if (node.left) { snap(id, 2, `先深入 ${id} 的左子树 ${node.left}。`); dfs(node.left); }
        visited.push(id);
        snap(id, 3, `【中序】左子树完毕，访问根结点 ${id}！已输出：[${visited.join(' → ')}]。`);
        if (node.right) { snap(id, 4, `再深入 ${id} 的右子树 ${node.right}。`); dfs(node.right); }
      } else {
        if (node.left) { snap(id, 2, `先深入 ${id} 的左子树 ${node.left}。`); dfs(node.left); }
        if (node.right) { snap(id, 3, `再深入 ${id} 的右子树 ${node.right}。`); dfs(node.right); }
        visited.push(id);
        snap(id, 4, `【后序】左右子树均完毕，访问根结点 ${id}！已输出：[${visited.join(' → ')}]。`);
      }

      stackOrQueue.pop();
      snap(id, 5, `结点 ${id} 递归返回，出栈。`);
    }

    dfs(preset.root);
    snap(null, 5, `遍历完成！最终输出序列：${visited.join(' ')}。`);
    return steps;
  }

  /* ========================= 算法原理与核心流程概念库（随算法联动） ========================= */
  const ALGO_CONCEPTS = {
    sort: {
      quick: {
        title: '快速排序（Quick Sort · 严蔚敏挖坑填数版）',
        badges: ['平均 O(n log n)', '最坏 O(n²)', '空间 O(log n)', '不稳定'],
        idea: '采用「分治 + 挖坑填数」思想：任选一个元素当枢轴（pivot），通过一趟划分把所有比它小的挪到左边、比它大的挪到右边，枢轴直接定死在最终有序位置，再对左右两个子区间递归重复。',
        steps: [
          '挖坑定枢轴：默认取区间首元素 A[low] 存入 pivot，此时 low 位置相当于腾出一个“空坑”。',
          '右指针 high 从右向左扫描：跳过所有 ≥ pivot 的元素，找到第一个 < pivot 的元素，填入左坑 A[low]，此时 high 变成新坑。',
          '左指针 low 从左向右扫描：跳过所有 ≤ pivot 的元素，找到第一个 > pivot 的元素，填入右坑 A[high]，此时 low 再次变成新坑。',
          '交替重复第 2、3 步直到 low == high，将 pivot 填回 A[low] 完成归位；再递归排序 [l..low-1] 与 [low+1..r]。'
        ],
        tip: '每趟划分至少确定 1 个元素（枢轴）的最终位置；原序列基本有序/逆序时退化为 O(n²)，实际工程常用“三数取中”或随机选枢轴优化。'
      },
      insert: {
        title: '直接插入排序（Straight Insertion Sort）',
        badges: ['平均 O(n²)', '最好 O(n)', '空间 O(1)', '稳定'],
        idea: '就像打扑克牌理牌：把数组分为左侧“有序区”和右侧“无序区”，每趟从无序区拿第一张牌 key，从后往前插进有序区的合适位置。',
        steps: [
          '初始默认 A[0] 自成有序区，从 i = 1 开始依次处理每个待插元素 key = A[i]。',
          '从有序区末尾 j = i - 1 向前比较：只要 A[j] > key，就把 A[j] 整体后移一位（A[j+1] = A[j]），为 key 腾空位。',
          '遇到 A[j] ≤ key 或 j < 0 时停止，把 key 放入 A[j+1]，有序区长度加 1。'
        ],
        tip: '序列越接近有序越快（完全有序时只需比较 n-1 次、移动 0 次，达到 O(n)）；前 k 趟结束后仅保证前 k+1 个元素局部有序，不保证任何元素处于最终位置。'
      },
      shell: {
        title: '希尔排序（Shell Sort · 缩小增量排序）',
        badges: ['平均 ~O(n^1.3)', '最坏 O(n²)', '空间 O(1)', '不稳定'],
        idea: '直接插入排序的升级版：先用较大步长 dk 把序列分成若干交错子表分别做插入排序，让小元素大跨步往前跳，使整体“基本有序”，最后以 dk = 1 收尾。',
        steps: [
          '选定递减增量序列（本演示采用希尔原始增量 dk = ⌊n/2⌋, ⌊n/4⌋, …, 1）。',
          '对当前增量 dk，将相隔 dk 的元素视为同一逻辑组，对各组分别执行直接插入排序。',
          '每趟缩小 dk 重复分组插排，直到最后一趟 dk = 1 对全体做一次极快的直接插入排序完成。'
        ],
        tip: '由于相同元素可能被分到不同步长组而发生相对位置颠倒，希尔排序不稳定；最后一趟增量必须为 1。'
      },
      heap: {
        title: '堆排序（Heap Sort · 大根堆升序）',
        badges: ['时间 O(n log n)', '最坏 O(n log n)', '空间 O(1)', '不稳定'],
        idea: '把数组看成一棵完全二叉树，先建成“大根堆”（每个父结点 ≥ 左右孩子），堆顶 A[0] 必为最大值；不断把堆顶换到末尾并缩小堆规模重新调整。',
        steps: [
          '初建大根堆：从最后一个非叶子结点 ⌊n/2⌋ - 1 开始，自底向上逐个向下筛选（HeapAdjust），使整棵树满足大根堆性质（建堆耗时仅 O(n)）。',
          '堆顶归位：将堆顶最大值 A[0] 与当前堆尾 A[end] 交换，此时最大值已固定在最终位置。',
          '重建堆：将剩余的 end 个元素从根结点 0 开始向下筛选恢复大根堆，重复交换与筛选 n-1 趟即可。'
        ],
        tip: '升序排用大根堆、降序排用小根堆！最坏情况依然严格 O(n log n)，非常适合求海量数据中“前 K 大/小（Top-K）”问题。'
      },
      merge: {
        title: '二路归并排序（2-Way Merge Sort）',
        badges: ['时间 O(n log n)', '最坏 O(n log n)', '空间 O(n)', '稳定'],
        idea: '典型分治算法：先把序列一分为二递归拆到单个元素（天然有序），再自底向上把相邻两个有序子序列两两合并（Merge）成更大的有序序列。',
        steps: [
          '分解（Divide）：取中点 mid = (l + r) / 2，递归对左半部 [l..mid] 和右半部 [mid+1..r] 排序。',
          '双指针合并（Merge）：用指针 i、j 分别指向两个有序子段开头，每次比较 A[i] 与 A[j]，把较小者放入辅助数组 B[] 并后移对应指针。',
          '收尾拷回：将尚未走完的那一段剩余元素直接追加进 B[]，再整体复制回原数组 A[l..r]。'
        ],
        tip: '唯一同时满足“最坏 O(n log n) 且稳定”的经典内部排序，缺点是需要 O(n) 额外辅助数组；也是外部排序（磁盘大文件排序）的核心基础。'
      },
      bubble: {
        title: '冒泡排序（Bubble Sort · 带提前终止优化）',
        badges: ['平均 O(n²)', '最好 O(n)', '空间 O(1)', '稳定'],
        idea: '通过相邻元素两两比较、逆序就交换，让较大的元素像气泡一样逐趟“浮”到数组末尾。',
        steps: [
          '第 i 趟从头到尾扫描未排序区间 [0..n-1-i]，依次比较相邻的 A[j] 和 A[j+1]。',
          '若 A[j] > A[j+1] 则立即交换两者，并标记本趟发生过交换（swapped = true）。',
          '每趟结束必有一个当前最大值归位到末尾；若整趟未发生任何交换，说明序列已完全有序，直接 break 提前结束。'
        ],
        tip: '只有严格大于（>）才交换，因此相等元素相对次序不变，属于稳定排序；每趟至少确定 1 个元素的最终位置。'
      }
    },
    kmp: {
      title: 'KMP 字符串模式匹配（Knuth-Morris-Pratt）',
      badges: ['时间 O(n + m)', '空间 O(m)', '主串 i 永不回溯'],
      idea: '朴素暴力匹配一旦失配就要把主串指针 i 退回去重头比；KMP 利用模式串自身的前后缀重复信息（next 数组），失配时主串指针 i 留在原地，只让模式串指针 j 智能滑到下一个对齐位置。',
      steps: [
        '预处理模式串 T：计算 next[j]，含义是“当 T[j] 失配时，j 应该回退到的位置”（严蔚敏 1-indexed 口径下 next[1]=0，其余等于 T[1..j-1] 的最长相等真前后缀长度 + 1）。',
        '同步扫描匹配：若 j == 0 或当前字符 S[i] == T[j]，则 i、j 同时向右走一步（++i, ++j）。',
        '失配智能回退：若 S[i] ≠ T[j]，主串 i 不动，模式串令 j = next[j]（启用 nextval 时可跳过注定再次失配的相同字符）。',
        '结束判定：当 j > T.len 时匹配成功，起始位置为 i - T.len。'
      ],
      tip: '手算 nextval[j] 口诀：先算出 next[j]，从左到右看，如果 T[j] == T[next[j]] 就直接抄 nextval[next[j]]，否则照抄 next[j]。'
    },
    dijkstra: {
      title: 'Dijkstra 单源最短路径算法',
      badges: ['贪心策略', '邻接矩阵 O(V²)', '堆优化 O((V+E)logV)', '不支持负权边'],
      idea: '按“离起点由近到远”的顺序逐个确定最短路径：维护已确定最短路的顶点集合 S，每轮从尚未确定的顶点中挑出当前距离起点最近的顶点 u 加入 S，并用 u 去尝试缩短它所有邻居的距离（松弛操作）。',
      steps: [
        '初始化：起点 dist[start] = 0，其余所有顶点 dist[v] = ∞，前驱 path[v] = -1，已确定集合 S = ∅。',
        '贪心选点：在所有未加入 S 的顶点中，选出 dist[u] 最小的顶点 u，将其正式加入集合 S（此时 dist[u] 已是最终最短距离，永不再改）。',
        '边松弛（Relax）：遍历 u 的每一条出边 u → v（权值 w），若 v ∉ S 且 dist[u] + w < dist[v]，则更新 dist[v] = dist[u] + w，并记录前驱 path[v] = u。',
        '重复第 2、3 步共 n 轮（或剩余点均不可达），即得起点到所有顶点的最短距离与路径树。'
      ],
      tip: '因为一旦顶点加入 S 就假定以后不会再被绕路变短，所以图中一旦存在负权边，Dijkstra 的贪心前提就会失效（含负权边应改用 Bellman-Ford / SPFA）。'
    },
    tree: {
      preorder: {
        title: '二叉树先序遍历（Preorder · 根 → 左 → 右）',
        badges: ['深度优先 DFS', '时间 O(n)', '空间 O(h)', '借助递归栈'],
        idea: '每到达一棵子树，先把当前“根结点”立刻访问输出，再一头扎进左子树递归，左子树全走完后再去右子树。',
        steps: [
          '若当前结点为空（NULL），直接返回上一层递归。',
          '① 先访问当前根结点（visit(T)），将其加入输出序列。',
          '② 递归先序遍历左子树 PreOrder(T->lchild)。',
          '③ 递归先序遍历右子树 PreOrder(T->rchild)。'
        ],
        tip: '先序序列的第一个元素永远是整棵树（或当前子树）的根结点；配合中序序列可唯一还原整棵二叉树。'
      },
      inorder: {
        title: '二叉树中序遍历（Inorder · 左 → 根 → 右）',
        badges: ['深度优先 DFS', '时间 O(n)', '空间 O(h)', 'BST 中序必有序'],
        idea: '先把左子树一路走到底并全部输出后，回退时再访问当前根结点，最后才去遍历右子树。',
        steps: [
          '若当前结点为空（NULL），直接返回。',
          '① 先一路向左递归遍历左子树 InOrder(T->lchild)。',
          '② 左子树返回后，访问当前根结点（visit(T)）。',
          '③ 最后递归遍历右子树 InOrder(T->rchild)。'
        ],
        tip: '二叉排序树（BST）的中序遍历结果一定是严格递增序列！中序序列中“根结点左侧全是左子树、右侧全是右子树”。'
      },
      postorder: {
        title: '二叉树后序遍历（Postorder · 左 → 右 → 根）',
        badges: ['深度优先 DFS', '时间 O(n)', '空间 O(h)', '自底向上汇总'],
        idea: '必须把左子树、右子树全部处理完毕后，最后才访问根结点，非常适合需要先收集子树信息再汇总给父结点的场景（如求树高、释放树内存）。',
        steps: [
          '若当前结点为空（NULL），直接返回。',
          '① 先递归遍历左子树 PostOrder(T->lchild)。',
          '② 再递归遍历右子树 PostOrder(T->rchild)。',
          '③ 左右子树都返回后，最后访问当前根结点（visit(T)）。'
        ],
        tip: '后序序列的最后一个元素永远是整棵树（或当前子树）的根结点；非递归后序遍历需记录上一个刚访问的结点 prev 以判断右子树是否已走完。'
      },
      levelorder: {
        title: '二叉树层次遍历（Level Order · 队列 BFS）',
        badges: ['广度优先 BFS', '时间 O(n)', '空间 O(w)', '借助先进先出队列'],
        idea: '按“从上到下、从左到右”逐层扫描整棵树：利用队列“先进先出（FIFO）”的特性，每出队访问一个结点，就把它的左右孩子按顺序排到队尾。',
        steps: [
          '初始化一个空队列 Q，将根结点 root 入队。',
          '当队列非空时循环：弹出队头结点 p 并立刻访问输出（visit(p)）。',
          '若 p 有左孩子则左孩子入队，若 p 有右孩子则右孩子入队。',
          '重复出队与入队直到队列为空，所有结点即按层次顺序输出完毕。'
        ],
        tip: '层次遍历必须用队列（不能用栈）；常用于求二叉树最大宽度、判断是否为完全二叉树、求最短根叶路径。'
      }
    }
  };

  function getCurrentConcept() {
    if (state.tab === 'sort') return ALGO_CONCEPTS.sort[state.sortType] || ALGO_CONCEPTS.sort.quick;
    if (state.tab === 'kmp') return ALGO_CONCEPTS.kmp;
    if (state.tab === 'dijkstra') return ALGO_CONCEPTS.dijkstra;
    return ALGO_CONCEPTS.tree[state.treeOrder] || ALGO_CONCEPTS.tree.preorder;
  }

  /* ========================= 完整 C++ 可运行代码库（随算法联动） ========================= */
  const FULL_CPP_CODE = {
    sort: {
      quick: {
        title: '快速排序（严蔚敏挖坑填数版 · 完整 C++）',
        code: `#include <iostream>
#include <vector>
using namespace std;

int Partition(vector<int>& A, int low, int high) {
    int pivot = A[low]; // 取区间首元素作枢轴
    while (low < high) {
        while (low < high && A[high] >= pivot) --high;
        A[low] = A[high]; // 比枢轴小的移到左端
        while (low < high && A[low] <= pivot) ++low;
        A[high] = A[low]; // 比枢轴大的移到右端
    }
    A[low] = pivot; // 枢轴最终归位
    return low;
}

void QuickSort(vector<int>& A, int low, int high) {
    if (low < high) {
        int pos = Partition(A, low, high);
        QuickSort(A, low, pos - 1);
        QuickSort(A, pos + 1, high);
    }
}

int main() {
    vector<int> A = {5, 1, 4, 3, 7, 2, 8, 6};
    QuickSort(A, 0, (int)A.size() - 1);
    for (int x : A) cout << x << " ";
    return 0;
}`
      },
      insert: {
        title: '直接插入排序（完整 C++）',
        code: `#include <iostream>
#include <vector>
using namespace std;

void InsertSort(vector<int>& A) {
    int n = (int)A.size();
    for (int i = 1; i < n; ++i) {
        int key = A[i];
        int j = i - 1;
        while (j >= 0 && A[j] > key) {
            A[j + 1] = A[j]; // 大于 key 的元素依次后移
            --j;
        }
        A[j + 1] = key; // 插入有序区正确位置
    }
}

int main() {
    vector<int> A = {76, 54, 109, 34, 86};
    InsertSort(A);
    for (int x : A) cout << x << " ";
    return 0;
}`
      },
      shell: {
        title: '希尔排序（增量 dk = n/2 递减 · 完整 C++）',
        code: `#include <iostream>
#include <vector>
using namespace std;

void ShellSort(vector<int>& A) {
    int n = (int)A.size();
    for (int dk = n / 2; dk >= 1; dk /= 2) {
        for (int i = dk; i < n; ++i) {
            int key = A[i], j = i - dk;
            while (j >= 0 && A[j] > key) {
                A[j + dk] = A[j];
                j -= dk;
            }
            A[j + dk] = key;
        }
    }
}

int main() {
    vector<int> A = {49, 38, 65, 97, 76, 13, 27, 49};
    ShellSort(A);
    for (int x : A) cout << x << " ";
    return 0;
}`
      },
      heap: {
        title: '堆排序（大根堆建堆与下滤 · 完整 C++）',
        code: `#include <iostream>
#include <vector>
#include <utility>
using namespace std;

// 对以 root 为根、大小为 size 的子树向下调整为大根堆
void HeapAdjust(vector<int>& A, int root, int size) {
    int cur = root, key = A[root];
    for (int child = 2 * cur + 1; child < size; child = 2 * cur + 1) {
        if (child + 1 < size && A[child + 1] > A[child]) ++child;
        if (A[child] > key) {
            A[cur] = A[child];
            cur = child;
        } else break;
    }
    A[cur] = key;
}

void HeapSort(vector<int>& A) {
    int n = (int)A.size();
    for (int i = n / 2 - 1; i >= 0; --i) HeapAdjust(A, i, n);
    for (int end = n - 1; end > 0; --end) {
        swap(A[0], A[end]);      // 堆顶最大值换到末尾
        HeapAdjust(A, 0, end);   // 重新调整剩余元素
    }
}

int main() {
    vector<int> A = {49, 38, 65, 97, 76, 13, 27, 49};
    HeapSort(A);
    for (int x : A) cout << x << " ";
    return 0;
}`
      },
      merge: {
        title: '二路归并排序（稳定 O(n log n) · 完整 C++）',
        code: `#include <iostream>
#include <vector>
using namespace std;

void Merge(vector<int>& A, vector<int>& tmp, int l, int mid, int r) {
    int i = l, j = mid + 1, k = l;
    while (i <= mid && j <= r) {
        tmp[k++] = (A[i] <= A[j]) ? A[i++] : A[j++];
    }
    while (i <= mid) tmp[k++] = A[i++];
    while (j <= r) tmp[k++] = A[j++];
    for (int p = l; p <= r; ++p) A[p] = tmp[p];
}

void MergeSort(vector<int>& A, vector<int>& tmp, int l, int r) {
    if (l >= r) return;
    int mid = l + (r - l) / 2;
    MergeSort(A, tmp, l, mid);
    MergeSort(A, tmp, mid + 1, r);
    Merge(A, tmp, l, mid, r);
}

int main() {
    vector<int> A = {49, 38, 65, 97, 76, 13, 27, 49};
    vector<int> tmp(A.size());
    MergeSort(A, tmp, 0, (int)A.size() - 1);
    for (int x : A) cout << x << " ";
    return 0;
}`
      },
      bubble: {
        title: '冒泡排序（带提前终止优化 · 完整 C++）',
        code: `#include <iostream>
#include <vector>
#include <utility>
using namespace std;

void BubbleSort(vector<int>& A) {
    int n = (int)A.size();
    for (int i = 0; i < n - 1; ++i) {
        bool swapped = false;
        for (int j = 0; j < n - 1 - i; ++j) {
            if (A[j] > A[j + 1]) {
                swap(A[j], A[j + 1]);
                swapped = true;
            }
        }
        if (!swapped) break; // 本趟无交换说明已有序
    }
}

int main() {
    vector<int> A = {49, 38, 65, 97, 76, 13, 27, 49};
    BubbleSort(A);
    for (int x : A) cout << x << " ";
    return 0;
}`
      }
    },
    kmp: {
      title: 'KMP 模式匹配（含 next & nextval · 完整 C++）',
      code: `#include <iostream>
#include <vector>
#include <string>
using namespace std;

// 0-based 标准版（与本校真题 next[0] = -1 完全一致！）
vector<int> buildNext(const string& T) {
    int m = (int)T.size();
    vector<int> nxt(m, -1);
    int i = 0, j = -1;
    while (i < m - 1) {
        if (j == -1 || T[i] == T[j]) {
            ++i; ++j;
            nxt[i] = j;
        } else {
            j = nxt[j];
        }
    }
    return nxt;
}

vector<int> buildNextVal(const string& T) {
    vector<int> nxt = buildNext(T);
    vector<int> nxtval(T.size(), -1);
    for (size_t i = 1; i < T.size(); ++i) {
        if (nxt[i] != -1 && T[i] == T[nxt[i]]) nxtval[i] = nxtval[nxt[i]];
        else nxtval[i] = nxt[i];
    }
    return nxtval;
}

int KMP(const string& S, const string& T, bool useNextVal = true) {
    vector<int> nxt = useNextVal ? buildNextVal(T) : buildNext(T);
    int i = 0, j = 0, n = (int)S.size(), m = (int)T.size();
    while (i < n && j < m) {
        if (j == -1 || S[i] == T[j]) { ++i; ++j; }
        else j = nxt[j];
    }
    return (j == m) ? (i - m) : -1;
}

int main() {
    string S = "ababaababaabab", T = "ababaabab";
    cout << "Match index (0-based): " << KMP(S, T) << endl;
    return 0;
}`
    },
    dijkstra: {
      title: 'Dijkstra 单源最短路 + 路径还原（完整 C++）',
      code: `#include <iostream>
#include <vector>
using namespace std;

const int INF = 0x3f3f3f3f;

void Dijkstra(int n, int start, const vector<vector<int>>& g,
              vector<int>& dist, vector<int>& path) {
    dist.assign(n, INF);
    path.assign(n, -1);
    vector<bool> S(n, false);
    dist[start] = 0;

    for (int round = 0; round < n; ++round) {
        int u = -1;
        for (int i = 0; i < n; ++i)
            if (!S[i] && (u == -1 || dist[i] < dist[u])) u = i;
        if (u == -1 || dist[u] == INF) break;
        S[u] = true; // 加入已确定集合 S

        for (int v = 0; v < n; ++v) {
            if (!S[v] && g[u][v] < INF && dist[u] + g[u][v] < dist[v]) {
                dist[v] = dist[u] + g[u][v];
                path[v] = u; // 记录前驱顶点
            }
        }
    }
}

void printPath(int v, const vector<int>& path) {
    if (v == -1) return;
    printPath(path[v], path);
    cout << "V" << v << " ";
}

int main() {
    int n = 6;
    vector<vector<int>> g(n, vector<int>(n, INF));
    g[0][1]=10; g[0][2]=5; g[1][3]=1; g[1][2]=2;
    g[2][1]=3;  g[2][3]=9; g[2][4]=2; g[3][5]=4; g[4][3]=6; g[4][5]=7;

    vector<int> dist, path;
    Dijkstra(n, 0, g, dist, path);
    for (int i = 0; i < n; ++i) {
        cout << "V0 -> V" << i << " dist=" << dist[i] << " path: ";
        printPath(i, path);
        cout << endl;
    }
    return 0;
}`
    },
    tree: {
      preorder: {
        title: '二叉树先序遍历（递归 + 栈非递归 · 完整 C++）',
        code: `#include <iostream>
#include <stack>
using namespace std;

struct BiNode {
    char data;
    BiNode *lchild, *rchild;
    BiNode(char c) : data(c), lchild(nullptr), rchild(nullptr) {}
};

// 递归版：根 -> 左 -> 右
void PreOrder(BiNode* T) {
    if (!T) return;
    cout << T->data << " ";
    PreOrder(T->lchild);
    PreOrder(T->rchild);
}

// 非递归版（利用栈）
void PreOrderIter(BiNode* root) {
    if (!root) return;
    stack<BiNode*> st;
    st.push(root);
    while (!st.empty()) {
        BiNode* p = st.top(); st.pop();
        cout << p->data << " ";
        if (p->rchild) st.push(p->rchild); // 先压右再压左，保证左先出栈
        if (p->lchild) st.push(p->lchild);
    }
}`
      },
      inorder: {
        title: '二叉树中序遍历（递归 + 栈非递归 · 完整 C++）',
        code: `#include <iostream>
#include <stack>
using namespace std;

struct BiNode {
    char data;
    BiNode *lchild, *rchild;
};

// 递归版：左 -> 根 -> 右
void InOrder(BiNode* T) {
    if (!T) return;
    InOrder(T->lchild);
    cout << T->data << " ";
    InOrder(T->rchild);
}

// 非递归版（高频必考！）
void InOrderIter(BiNode* root) {
    stack<BiNode*> st;
    BiNode* p = root;
    while (p || !st.empty()) {
        while (p) { st.push(p); p = p->lchild; } // 一路向左入栈
        p = st.top(); st.pop();
        cout << p->data << " ";                  // 出栈即访问
        p = p->rchild;                           // 转向右子树
    }
}`
      },
      postorder: {
        title: '二叉树后序遍历 & 后序销毁（完整 C++）',
        code: `#include <iostream>
#include <stack>
using namespace std;

struct BiNode {
    char data;
    BiNode *lchild, *rchild;
};

// 递归版：左 -> 右 -> 根
void PostOrder(BiNode* T) {
    if (!T) return;
    PostOrder(T->lchild);
    PostOrder(T->rchild);
    cout << T->data << " ";
}

// 非递归版（记录最近访问结点 last）
void PostOrderIter(BiNode* root) {
    stack<BiNode*> st;
    BiNode *p = root, *last = nullptr;
    while (p || !st.empty()) {
        while (p) { st.push(p); p = p->lchild; }
        BiNode* topNode = st.top();
        if (topNode->rchild && topNode->rchild != last) {
            p = topNode->rchild;
        } else {
            cout << topNode->data << " ";
            last = topNode;
            st.pop();
        }
    }
}`
      },
      levelorder: {
        title: '二叉树层次遍历 BFS（队列实现 · 完整 C++）',
        code: `#include <iostream>
#include <queue>
using namespace std;

struct BiNode {
    char data;
    BiNode *lchild, *rchild;
};

void LevelOrder(BiNode* root) {
    if (!root) return;
    queue<BiNode*> q;
    q.push(root);
    while (!q.empty()) {
        BiNode* p = q.front(); q.pop();
        cout << p->data << " ";
        if (p->lchild) q.push(p->lchild);
        if (p->rchild) q.push(p->rchild);
    }
}`
      }
    }
  };

  function getCurrentCppCard() {
    if (state.tab === 'sort') return FULL_CPP_CODE.sort[state.sortType] || FULL_CPP_CODE.sort.quick;
    if (state.tab === 'kmp') return FULL_CPP_CODE.kmp;
    if (state.tab === 'dijkstra') return FULL_CPP_CODE.dijkstra;
    return FULL_CPP_CODE.tree[state.treeOrder] || FULL_CPP_CODE.tree.preorder;
  }

  /* ========================= 渲染逻辑 ========================= */
  function rebuildSteps() {
    stopTimer();
    const presets = getPresets();
    if (state.tab === 'sort') {
      state.steps = buildSortSteps(state.sortType, state.sortInput);
    } else if (state.tab === 'kmp') {
      state.steps = buildKmpSteps(state.kmpText.trim(), state.kmpPattern.trim(), state.kmpUseNextVal);
    } else if (state.tab === 'dijkstra') {
      const p = presets.dijkstra[state.dijkstraPresetIdx] || presets.dijkstra[0];
      if (state.dijkstraStart >= p.nodes.length) state.dijkstraStart = 0;
      state.steps = buildDijkstraSteps(p, state.dijkstraStart);
    } else if (state.tab === 'tree') {
      const p = presets.tree[state.treePresetIdx] || presets.tree[0];
      state.steps = buildTreeSteps(p, state.treeOrder);
    }
    state.stepIdx = 0;
  }

  function renderCode(lines, activeLine) {
    return `<div class="code-viewer">${lines
      .map(
        (ln, idx) =>
          `<div class="code-line ${idx === activeLine ? 'active' : ''}"><span class="code-ln">${idx + 1}</span><span>${esc(ln)}</span></div>`
      )
      .join('')}</div>`;
  }

  function renderSortCanvas(step) {
    const maxV = Math.max(...step.arr.map((v) => Math.abs(v)), 1);
    const bars = step.arr
      .map((v, i) => {
        const h = Math.max(18, Math.round((Math.abs(v) / maxV) * 165));
        const tag = step.tags[i] || '';
        return `
          <div class="sort-bar-wrap">
            <div class="sort-bar-val">${v}</div>
            <div class="sort-bar ${step.states[i]}" style="height:${h}px"></div>
            <div class="sort-bar-idx">[${i}]</div>
            <div class="sort-bar-tag">${esc(tag)}</div>
          </div>`;
      })
      .join('');
    const passHtml = step.passes.length
      ? `<div class="pass-log"><strong>📝 逐趟结果记录（对照手算题）：</strong><br>${step.passes.map((p) => `<div>• ${esc(p)}</div>`).join('')}</div>`
      : '';
    return `
      <div style="display:flex;gap:12px;flex-wrap:wrap;font-size:12.5px;margin-bottom:6px;color:var(--text-muted)">
        <span>🟦 未排序</span><span>🟨 正在比较</span><span>🟥 交换/移动</span><span>🟪 枢轴/关键值</span><span>🟩 已归位</span>
        <span style="margin-left:auto;font-weight:700">比较: ${step.comps} 次 · 移动/交换: ${step.swaps} 次</span>
      </div>
      <div class="sort-bars">${bars}</div>
      ${passHtml}
    `;
  }

  function renderKmpCanvas(step) {
    const S = state.kmpText.trim();
    const T = state.kmpPattern.trim();
    const offset = step.status === 'found' ? step.foundAt - 1 : Math.max(0, step.i - Math.max(step.j, 1));

    const idxCells = Array.from(S).map((_, k) => `<div class="kmp-cell ghost" style="height:22px;font-size:11px;color:var(--text-soft)">${k + 1}</div>`).join('');
    const sCells = Array.from(S)
      .map((ch, k) => {
        let cls = '';
        if (step.status === 'found' && k + 1 >= step.foundAt && k + 1 < step.foundAt + T.length) cls = 'found';
        else if (k + 1 === step.i) cls = step.status === 'match' ? 'match' : step.status === 'mismatch' ? 'mismatch' : 'active';
        return `<div class="kmp-cell ${cls}">${esc(ch)}</div>`;
      })
      .join('');

    const ghostLead = Array.from({ length: offset }).map(() => `<div class="kmp-cell ghost"></div>`).join('');
    const tCells = Array.from(T)
      .map((ch, k) => {
        let cls = '';
        if (step.status === 'found') cls = 'found';
        else if (k + 1 === step.j) cls = step.status === 'match' ? 'match' : step.status === 'mismatch' ? 'mismatch' : 'active';
        else if (k + 1 < step.j) cls = 'match';
        return `<div class="kmp-cell ${cls}">${esc(ch)}</div>`;
      })
      .join('');

    const thIdx = Array.from(T).map((_, k) => `<th>${k + 1}</th>`).join('');
    const tdCh = Array.from(T).map((ch) => `<td><strong>${esc(ch)}</strong></td>`).join('');
    const tdNext = step.next.slice(1).map((v, k) => `<td class="${!state.kmpUseNextVal && k + 1 === step.j && step.status === 'mismatch' ? 'hl-cell' : ''}">${v}</td>`).join('');
    const tdNextVal = step.nextval.slice(1).map((v, k) => `<td class="${state.kmpUseNextVal && k + 1 === step.j && step.status === 'mismatch' ? 'hl-cell' : ''}">${v}</td>`).join('');
    const tdZero = step.next.slice(1).map((v) => `<td>${v - 1}</td>`).join('');

    return `
      <div style="margin-bottom:12px;">
        <div style="font-size:12.5px;font-weight:700;margin-bottom:6px;color:var(--text-muted)">模式串 T 的 next[] / nextval[] 手算对照表（当前比较次数：${step.comps}）</div>
        <table class="mini-table">
          <tr><th>位置 j</th>${thIdx}</tr>
          <tr><th>T[j]</th>${tdCh}</tr>
          <tr><th>next[j] (1起)</th>${tdNext}</tr>
          <tr><th>nextval[j]</th>${tdNextVal}</tr>
          <tr><th style="color:var(--text-soft)">0-indexed 等价</th>${tdZero}</tr>
        </table>
      </div>
      <div style="overflow-x:auto;padding-top:6px;">
        <div class="kmp-row"><div class="kmp-label">下标 i</div>${idxCells}</div>
        <div class="kmp-row"><div class="kmp-label">主串 S</div>${sCells}</div>
        <div class="kmp-row"><div class="kmp-label">模式串 T</div>${ghostLead}${tCells}</div>
      </div>
    `;
  }

  function renderDijkstraCanvas(step) {
    const presets = getPresets();
    const p = presets.dijkstra[state.dijkstraPresetIdx] || presets.dijkstra[0];
    const R = 22;

    const edgeSvg = p.edges
      .map((e) => {
        const a = p.nodes[e.u], b = p.nodes[e.v];
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len, uy = dy / len;
        // 双向边微微偏移
        const hasRev = p.edges.some((o) => o.u === e.v && o.v === e.u);
        const off = hasRev ? 9 : 0;
        const nx = -uy * off, ny = ux * off;
        const x1 = a.x + ux * R + nx, y1 = a.y + uy * R + ny;
        const x2 = b.x - ux * (R + 6) + nx, y2 = b.y - uy * (R + 6) + ny;
        const mx = (x1 + x2) / 2 + nx * 1.4, my = (y1 + y2) / 2 + ny * 1.4;
        const isRelax = step.relaxEdge && step.relaxEdge.u === e.u && step.relaxEdge.v === e.v;
        const isTreeEdge = step.path[e.v] === e.u;
        const stroke = isRelax ? '#f59e0b' : isTreeEdge ? '#10b981' : '#94a3b8';
        const sw = isRelax ? 3.5 : isTreeEdge ? 2.6 : 1.7;
        return `
          <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${sw}" marker-end="url(#arrow-${isRelax ? 'hl' : isTreeEdge ? 'ok' : 'base'})" />
          <rect x="${mx - 11}" y="${my - 10}" width="22" height="18" rx="5" fill="var(--surface)" stroke="${stroke}" stroke-width="1"/>
          <text x="${mx}" y="${my + 3}" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--text)">${e.w}</text>
        `;
      })
      .join('');

    const nodeSvg = p.nodes
      .map((nd) => {
        const isCur = step.currentU === nd.id;
        const isUpd = step.updatedV === nd.id;
        const isDone = step.visited[nd.id];
        const fill = isCur ? '#f59e0b' : isUpd ? '#2563eb' : isDone ? '#10b981' : 'var(--surface)';
        const textFill = isCur || isUpd || isDone ? '#ffffff' : 'var(--text)';
        const stroke = isCur ? '#b45309' : isDone ? '#047857' : '#64748b';
        const dVal = step.dist[nd.id] >= 1e9 ? '∞' : step.dist[nd.id];
        return `
          <circle cx="${nd.x}" cy="${nd.y}" r="${R}" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/>
          <text x="${nd.x}" y="${nd.y + 4}" text-anchor="middle" font-size="13" font-weight="800" fill="${textFill}">${nd.label}</text>
          <text x="${nd.x}" y="${nd.y + R + 15}" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--primary)">d=${dVal}</text>
        `;
      })
      .join('');

    const rows = p.nodes
      .map((nd) => {
        const dVal = step.dist[nd.id] >= 1e9 ? '∞' : step.dist[nd.id];
        const prev = step.path[nd.id] === -1 ? '-' : p.nodes[step.path[nd.id]].label;
        const cls = step.updatedV === nd.id ? 'hl-cell' : step.visited[nd.id] ? 'done-cell' : '';
        return `<tr><td><strong>${nd.label}</strong></td><td class="${cls}">${step.visited[nd.id] ? '✓ 在S中' : '未确定'}</td><td class="${cls}">${dVal}</td><td>${prev}</td></tr>`;
      })
      .join('');

    return `
      <svg class="viz-svg" viewBox="0 0 560 295">
        <defs>
          <marker id="arrow-base" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#94a3b8"/></marker>
          <marker id="arrow-hl" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#f59e0b"/></marker>
          <marker id="arrow-ok" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#10b981"/></marker>
        </defs>
        ${edgeSvg}
        ${nodeSvg}
      </svg>
      <table class="mini-table">
        <thead><tr><th>顶点</th><th>集合 S 状态</th><th>最短距离 dist[]</th><th>前驱 path[]</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  function renderTreeCanvas(step) {
    const presets = getPresets();
    const p = presets.tree[state.treePresetIdx] || presets.tree[0];
    const map = {};
    p.nodes.forEach((n) => (map[n.id] = n));
    const R = 21;

    const edges = [];
    p.nodes.forEach((n) => {
      ['left', 'right'].forEach((dir) => {
        if (n[dir] && map[n[dir]]) {
          const c = map[n[dir]];
          edges.push(`<line x1="${n.x}" y1="${n.y}" x2="${c.x}" y2="${c.y}" stroke="#94a3b8" stroke-width="2.2"/>`);
        }
      });
    });

    const nodes = p.nodes
      .map((n) => {
        const isCur = step.current === n.id;
        const isVis = step.visited.includes(n.id);
        const fill = isCur ? '#f59e0b' : isVis ? '#10b981' : 'var(--surface)';
        const textFill = isCur || isVis ? '#ffffff' : 'var(--text)';
        const stroke = isCur ? '#b45309' : isVis ? '#047857' : '#64748b';
        return `
          <circle cx="${n.x}" cy="${n.y}" r="${R}" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/>
          <text x="${n.x}" y="${n.y + 5}" text-anchor="middle" font-size="14" font-weight="800" fill="${textFill}">${esc(n.id)}</text>
        `;
      })
      .join('');

    const auxChips = step.aux.length
      ? step.aux.map((x) => `<span class="seq-chip">${esc(x)}</span>`).join('')
      : '<span style="font-size:12.5px;color:var(--text-soft)">空</span>';

    const outChips = step.visited.length
      ? step.visited.map((x, idx) => `<span class="seq-chip ${idx === step.visited.length - 1 ? 'latest' : ''}">${esc(x)}</span>`).join('')
      : '<span style="font-size:12.5px;color:var(--text-soft)">尚未输出</span>';

    return `
      <svg class="viz-svg" viewBox="0 0 520 248">
        ${edges.join('')}
        ${nodes}
      </svg>
      <div style="margin-top:10px;display:grid;gap:8px;">
        <div><strong style="font-size:12.5px;color:var(--text-muted)">📦 ${step.auxLabel}：</strong><div class="tree-seq">${auxChips}</div></div>
        <div><strong style="font-size:12.5px;color:var(--text-muted)">✅ 已输出遍历序列：</strong><div class="tree-seq">${outChips}</div></div>
      </div>
    `;
  }

  function renderInto(container) {
    if (!state.steps.length) rebuildSteps();
    const presets = getPresets();
    const step = state.steps[state.stepIdx] || state.steps[0];
    let codeLines = [];
    let canvasHtml = '';
    let inputsHtml = '';

    if (state.tab === 'sort') {
      codeLines = SORT_CODE[state.sortType];
      canvasHtml = renderSortCanvas(step);
      inputsHtml = `
        <div class="algo-input-row">
          <label>算法：</label>
          <select id="selSortType" class="select-input">
            <option value="quick" ${state.sortType === 'quick' ? 'selected' : ''}>快速排序（挖坑填数版）</option>
            <option value="insert" ${state.sortType === 'insert' ? 'selected' : ''}>直接插入排序</option>
            <option value="shell" ${state.sortType === 'shell' ? 'selected' : ''}>希尔排序 (dk=n/2)</option>
            <option value="heap" ${state.sortType === 'heap' ? 'selected' : ''}>堆排序（大根堆）</option>
            <option value="merge" ${state.sortType === 'merge' ? 'selected' : ''}>二路归并排序</option>
            <option value="bubble" ${state.sortType === 'bubble' ? 'selected' : ''}>冒泡排序</option>
          </select>
          <select id="selSortPreset" class="select-input">
            <option value="">切换预设样例…</option>
            ${presets.sort.map((p, i) => `<option value="${i}">${esc(p.name)}</option>`).join('')}
          </select>
          <input id="inpSortData" type="text" value="${esc(state.sortInput)}" style="flex:1 1 200px" placeholder="逗号分隔数字，如 49,38,65,97" />
          <button class="btn btn-sm btn-primary" id="btnApplySort" type="button">应用序列</button>
        </div>`;
    } else if (state.tab === 'kmp') {
      codeLines = KMP_CODE;
      canvasHtml = renderKmpCanvas(step);
      inputsHtml = `
        <div class="algo-input-row">
          <select id="selKmpPreset" class="select-input">
            <option value="">切换预设样例…</option>
            ${presets.kmp.map((p, i) => `<option value="${i}">${esc(p.name)}</option>`).join('')}
          </select>
          <label>主串 S：</label>
          <input id="inpKmpText" type="text" value="${esc(state.kmpText)}" style="width:160px" />
          <label>模式串 T：</label>
          <input id="inpKmpPat" type="text" value="${esc(state.kmpPattern)}" style="width:125px" />
          <label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer">
            <input id="chkNextVal" type="checkbox" ${state.kmpUseNextVal ? 'checked' : ''} /> 启用 nextval 优化
          </label>
          <button class="btn btn-sm btn-primary" id="btnApplyKmp" type="button">应用</button>
        </div>`;
    } else if (state.tab === 'dijkstra') {
      codeLines = DIJKSTRA_CODE;
      canvasHtml = renderDijkstraCanvas(step);
      const curP = presets.dijkstra[state.dijkstraPresetIdx] || presets.dijkstra[0];
      inputsHtml = `
        <div class="algo-input-row">
          <label>样例图：</label>
          <select id="selDijPreset" class="select-input">
            ${presets.dijkstra.map((p, i) => `<option value="${i}" ${i === state.dijkstraPresetIdx ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
          </select>
          <label>起点：</label>
          <select id="selDijStart" class="select-input">
            ${curP.nodes.map((n) => `<option value="${n.id}" ${n.id === state.dijkstraStart ? 'selected' : ''}>${esc(n.label)}</option>`).join('')}
          </select>
        </div>`;
    } else {
      codeLines = TREE_CODE[state.treeOrder];
      canvasHtml = renderTreeCanvas(step);
      inputsHtml = `
        <div class="algo-input-row">
          <label>样例树：</label>
          <select id="selTreePreset" class="select-input">
            ${presets.tree.map((p, i) => `<option value="${i}" ${i === state.treePresetIdx ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
          </select>
          <label>遍历方式：</label>
          <select id="selTreeOrder" class="select-input">
            <option value="preorder" ${state.treeOrder === 'preorder' ? 'selected' : ''}>先序遍历 (根-左-右)</option>
            <option value="inorder" ${state.treeOrder === 'inorder' ? 'selected' : ''}>中序遍历 (左-根-右)</option>
            <option value="postorder" ${state.treeOrder === 'postorder' ? 'selected' : ''}>后序遍历 (左-右-根)</option>
            <option value="levelorder" ${state.treeOrder === 'levelorder' ? 'selected' : ''}>层次遍历 (队列 BFS)</option>
          </select>
        </div>`;
    }

    const cppCard = getCurrentCppCard();
    const concept = getCurrentConcept();
    const conceptHtml = `
      <div class="algo-concept-card">
        <div class="algo-concept-head" id="btnToggleConcept">
          <div class="algo-concept-title-row">
            <span class="algo-concept-title">📖 算法原理：${esc(concept.title)}</span>
            <div class="algo-concept-badges">
              ${concept.badges.map((b) => `<span class="algo-concept-badge">${esc(b)}</span>`).join('')}
            </div>
          </div>
          <span class="algo-concept-toggle">${state.conceptOpen ? '收起原理 ▲' : '展开原理 ▼'}</span>
        </div>
        ${
          state.conceptOpen
            ? `<div class="algo-concept-body">
                <div class="algo-concept-idea"><strong>💡 核心思想：</strong>${esc(concept.idea)}</div>
                <div class="algo-concept-steps-title">⚙️ 它是如何一步步执行的：</div>
                <ol class="algo-concept-steps">
                  ${concept.steps.map((s) => `<li>${esc(s)}</li>`).join('')}
                </ol>
                <div class="algo-concept-tip"><strong>🎯 考场关键特征：</strong>${esc(concept.tip)}</div>
              </div>`
            : ''
        }
      </div>
    `;

    container.innerHTML = `
      <div class="algo-tabs">
        <button class="btn ${state.tab === 'sort' ? 'active' : ''}" data-algo-tab="sort" type="button">📊 经典排序对比</button>
        <button class="btn ${state.tab === 'kmp' ? 'active' : ''}" data-algo-tab="kmp" type="button">🔍 KMP 与 next/nextval</button>
        <button class="btn ${state.tab === 'dijkstra' ? 'active' : ''}" data-algo-tab="dijkstra" type="button">🗺️ Dijkstra 最短路</button>
        <button class="btn ${state.tab === 'tree' ? 'active' : ''}" data-algo-tab="tree" type="button">🌳 二叉树遍历</button>
      </div>

      ${conceptHtml}

      <div class="algo-workspace">
        <div class="algo-panel">
          ${inputsHtml}
          <div class="algo-controls">
            <button class="btn btn-sm" id="btnAlgoPrev" type="button" ${state.stepIdx <= 0 ? 'disabled' : ''}>⏮ 上一步</button>
            <button class="btn btn-sm btn-primary" id="btnAlgoPlay" type="button">${timer ? '⏸ 暂停' : '▶ 自动演示'}</button>
            <button class="btn btn-sm" id="btnAlgoNext" type="button" ${state.stepIdx >= state.steps.length - 1 ? 'disabled' : ''}>下一步 ⏭</button>
            <button class="btn btn-sm" id="btnAlgoReset" type="button">↺ 重置</button>
            <span style="margin-left:auto;font-size:12.5px;color:var(--text-muted);font-weight:700">
              步骤 ${state.stepIdx + 1} / ${state.steps.length}
            </span>
          </div>
          <div class="algo-canvas">${canvasHtml}</div>
          <div class="algo-explain">💡 ${esc(step.msg)}</div>
        </div>

        <div class="algo-side-stack">
          <div class="algo-panel">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
              <strong>核心算法伪代码（同步高亮）</strong>
              <select id="selAlgoSpeed" class="select-input" style="padding:4px 8px;font-size:12px;">
                <option value="1100" ${state.speed === 1100 ? 'selected' : ''}>慢速 (1.1s)</option>
                <option value="650" ${state.speed === 650 ? 'selected' : ''}>标准 (0.65s)</option>
                <option value="320" ${state.speed === 320 ? 'selected' : ''}>快速 (0.32s)</option>
              </select>
            </div>
            ${renderCode(codeLines, step.line)}
            <div style="margin-top:12px;font-size:12.5px;color:var(--text-muted);line-height:1.6;">
              <strong>📌 考场手算提醒：</strong>
              ${
                state.tab === 'sort'
                  ? '快排注意每次划分的“挖坑”顺序（严蔚敏版先动 high 再动 low）；堆排建堆从 ⌊n/2⌋ 处自底向上筛选；希尔与快排、堆排均<strong>不稳定</strong>，直插、冒泡、归并<strong>稳定</strong>。'
                  : state.tab === 'kmp'
                  ? '严蔚敏教材 1-indexed 口径下 <code>next[1]=0, next[2]=1</code>，其余位置看前一位最大相等前后缀长度 +1；求 <code>nextval[j]</code> 时若 <code>T[j]==T[next[j]]</code> 则直接抄 <code>nextval[next[j]]</code>。'
                  : state.tab === 'dijkstra'
                  ? 'Dijkstra <strong>不支持负权边</strong>！每轮从 V−S 中选 <code>dist</code> 最小点加入 S，仅对新加入点 u 的出边做松弛，时间复杂度 O(n²)（邻接矩阵）或 O((V+E)logV)。'
                  : '<strong>先序+中序</strong> 或 <strong>后序+中序</strong> 可唯一确定一棵二叉树；<strong>先序+后序</strong>不能唯一确定！层次遍历必须借助队列，非递归中序借助栈。'
              }
            </div>
          </div>

          <div class="algo-panel">
            <div class="cpp-box">
              <div class="cpp-box-head">
                <span>💻 ${esc(cppCard.title)}</span>
                <button class="cpp-copy-btn" id="btnAlgoCopyCpp" type="button">📋 复制 C++</button>
              </div>
              <pre class="cpp-pre" id="algoCppPre">${esc(cppCard.code)}</pre>
            </div>
          </div>
        </div>
      </div>
    `;

    // 绑定事件
    container.querySelectorAll('[data-algo-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.tab = btn.dataset.algoTab;
        rebuildSteps();
        renderInto(container);
      });
    });

    const rerender = () => renderInto(container);

    const toggleConceptBtn = container.querySelector('#btnToggleConcept');
    if (toggleConceptBtn) {
      toggleConceptBtn.addEventListener('click', () => {
        state.conceptOpen = !state.conceptOpen;
        rerender();
      });
    }

    container.querySelector('#btnAlgoPrev').addEventListener('click', () => {
      stopTimer();
      if (state.stepIdx > 0) state.stepIdx--;
      rerender();
    });
    container.querySelector('#btnAlgoNext').addEventListener('click', () => {
      stopTimer();
      if (state.stepIdx < state.steps.length - 1) state.stepIdx++;
      rerender();
    });
    container.querySelector('#btnAlgoReset').addEventListener('click', () => {
      stopTimer();
      state.stepIdx = 0;
      rerender();
    });
    container.querySelector('#btnAlgoPlay').addEventListener('click', () => {
      if (timer) {
        stopTimer();
        rerender();
      } else {
        if (state.stepIdx >= state.steps.length - 1) state.stepIdx = 0;
        timer = setInterval(() => {
          if (state.stepIdx < state.steps.length - 1) {
            state.stepIdx++;
            renderInto(container);
          } else {
            stopTimer();
            renderInto(container);
          }
        }, state.speed);
        rerender();
      }
    });
    container.querySelector('#selAlgoSpeed').addEventListener('change', (e) => {
      state.speed = Number(e.target.value);
      if (timer) {
        stopTimer();
        container.querySelector('#btnAlgoPlay').click();
      }
    });

    const copyBtn = container.querySelector('#btnAlgoCopyCpp');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        const pre = container.querySelector('#algoCppPre');
        if (pre && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(pre.textContent).then(() => {
            copyBtn.textContent = '✅ 已复制';
            setTimeout(() => (copyBtn.textContent = '📋 复制 C++'), 1400);
          });
        }
      });
    }

    // 各算法专属输入
    if (state.tab === 'sort') {
      container.querySelector('#selSortType').addEventListener('change', (e) => {
        state.sortType = e.target.value;
        rebuildSteps();
        rerender();
      });
      container.querySelector('#selSortPreset').addEventListener('change', (e) => {
        if (e.target.value === '') return;
        state.sortInput = presets.sort[Number(e.target.value)].data;
        rebuildSteps();
        rerender();
      });
      container.querySelector('#btnApplySort').addEventListener('click', () => {
        state.sortInput = container.querySelector('#inpSortData').value;
        rebuildSteps();
        rerender();
      });
    } else if (state.tab === 'kmp') {
      container.querySelector('#selKmpPreset').addEventListener('change', (e) => {
        if (e.target.value === '') return;
        const p = presets.kmp[Number(e.target.value)];
        state.kmpText = p.text;
        state.kmpPattern = p.pattern;
        rebuildSteps();
        rerender();
      });
      container.querySelector('#chkNextVal').addEventListener('change', (e) => {
        state.kmpUseNextVal = e.target.checked;
        rebuildSteps();
        rerender();
      });
      container.querySelector('#btnApplyKmp').addEventListener('click', () => {
        state.kmpText = container.querySelector('#inpKmpText').value || 'ababaabaabcac';
        state.kmpPattern = container.querySelector('#inpKmpPat').value || 'abaabcac';
        rebuildSteps();
        rerender();
      });
    } else if (state.tab === 'dijkstra') {
      container.querySelector('#selDijPreset').addEventListener('change', (e) => {
        state.dijkstraPresetIdx = Number(e.target.value);
        state.dijkstraStart = 0;
        rebuildSteps();
        rerender();
      });
      container.querySelector('#selDijStart').addEventListener('change', (e) => {
        state.dijkstraStart = Number(e.target.value);
        rebuildSteps();
        rerender();
      });
    } else {
      container.querySelector('#selTreePreset').addEventListener('change', (e) => {
        state.treePresetIdx = Number(e.target.value);
        rebuildSteps();
        rerender();
      });
      container.querySelector('#selTreeOrder').addEventListener('change', (e) => {
        state.treeOrder = e.target.value;
        rebuildSteps();
        rerender();
      });
    }
  }

  return {
    mount(container) {
      rebuildSteps();
      renderInto(container);
    },
    unmount() {
      stopTimer();
    }
  };
})();
