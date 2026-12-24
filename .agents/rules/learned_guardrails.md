# 确定性防错与提效记忆（Learned Guardrails）

> 由运行日志审计自动沉淀；每轮定时任务启动时自动加载免疫。

1. **Python 命令行防转义报错**：禁止在 `python3 -c "..."` 的 f-string `{...}` 表达式内写反斜杠 `\`（会触发 SyntaxError）；复杂校验或审计优先调用独立脚本（如 `scripts/rsi_site_audit.py`）。
2. **图片体积自动控制**：`assets/images/real/` 单张 JPEG 超过 `200 KB` 会显著推高 Capacitor APK/IPA 包体积。新抓图由 `fetch_real_photos.py` 双阶段 `sips` 压缩，存量超标图由 `rsi_site_audit.py --slim` 自动压回 `<= 200 KB`。
3. **禁止跨站污染**：本仓库保持独立内容更新，自媒体项目仅单向只读本仓库 `data/guides/` 与 `assets/images/real/`；严禁在攻略站或自动化提示词中强塞自媒体营销文案。
4. **Git 沙盒锁与干净工作区**：审计时运行 `build_site.py` 若产生非预期临时文件，务必在结束前用 `git status -s` 核对干净；若遇 `.git/index.lock` 沙盒权限拦截，仅对必要 git 命令请求沙盒外执行。
5. **严禁伪造信息**：所有开放时间、预约规则、闭店动态与多平台口碑必须经 `search_web` 真实检索并标注来源归属，绝不编造虚构用户名或未核实链接。
6. **抓图后必须复跑瘦身与视觉验图**：`fetch_real_photos.py` 两轮压缩后偶有高细节图仍达 `220–290 KB`，且宽泛地名+market 查询易命中非美食摊位；抓图后须执行 `rsi_site_audit.py --slim` 压回 `<= 200 KB` 并抽检图片内容与文字主题一致。
7. **Wikimedia 抓图防地铁站/同名商业误匹配**：检索与地铁站同名的古建地标（如 `应天门`、`丽景门`）或古城商业区时，Wikimedia 相关性首位易命中地铁站台或连锁餐饮外观；应优先核对候选文件名（排除 `Station` / `Platform` 等）或使用精确英文地标名（如 `Yingtian Gate at Night`），并在抓图后抽检实景主体一致。
8. **Wikimedia 地标抓图防古画/展板/文创雪糕误匹配**：搜索博物馆或古塔等文化地标时，泛关键词（如 `Museum exterior` / `Pagoda`）易命中馆藏古画、展厅导览墙或景区文创雪糕广告牌；应先在 Commons 检索 `intitle:` 精确建筑名并核对文件名，且写入 JSON 前务必用 `read_file` 抽检确认实景主体与地点一致。
9. **华南与港澳地标 Wikimedia 繁简词条互补检索**：珠三角与粤港澳冷门地标或传统名点（如顺德清晖园、华盖路、双皮奶、腊味煲仔饭）在 Wikimedia Commons 常以繁体（`清暉園`、`順德`、`華蓋路`）或 `intitle:` 英文归档，纯简体关键词易返回 0 结果；检索时应同步使用英文名、繁体名与 `intitle:` 精确前缀。
10. **Wikimedia API 批量检索防 429 限流与 `sips` 原地覆盖陷阱**：批量检索 Commons 候选图时每次请求间隔 `1.2–1.5s` 可稳定规避 `HTTP 429 Too Many Requests`（且 `intitle:` 勿带逗号）；用 macOS `sips` 压缩图片时不能直接 `--out` 原路径覆盖，须先输出到 `.tmp.jpg` 再 `mv` 替换，并随后用 `rsi_site_audit.py --slim` 复核 `<= 200 KB`。
11. **`fetch_real_photos.py` 200–220 KB 边缘图二次瘦身参数**：`fetch_real_photos.py` 二次压缩（1080px / quality 66）后高细节图偶仍落于 `201–220 KB`（恰好低于 `rsi_site_audit.py --slim` 的 `220 KB` 触发线但高于 `200 KB` 目标）；对此类边缘图若用 `sips` 以 `quality >= 70` 再压反而会体积反弹膨胀，须直接用 `-Z 1000 -s formatOptions 62` 压至 `<= 200 KB`。
12. **Wikimedia Commons 抓图防 SSL EOF 中断与跨类误匹配**：批量调用 `fetch_real_photos.py` 检索外网时须使用沙盒外网络且避免在 `&&` 链中直接串联未重试请求（偶发 `SSL EOF` 会中断整条链）；同时含美食泛英文词（如 `Crayfish spicy China`）极易命中无关工程/街景图，须先核对 `File:` 标题并用中文菜名精确检索，落盘后再用 `read_file` 逐张核验主体。
13. **夜市与小吃街实景图防东南亚唐人街/外省招牌穿帮**：检索 `night market food`、`grilled skewers` 或连锁卤味店（如 `鸭脖`）时，Commons 候选常混入海外唐人街（如“芭堤雅唐人街”）、菲律宾烤串摊或外省城门匾额（如“东莞商业起源地”）；若广搜命中带外地招牌图，应改用纯净菜品特写或先以 MediaWiki `titles=File:...` 精确拉取无地标文字干扰的实景图后再用 `read_file` 终审。
14. **Wikimedia Commons 检索防过度 `AND` 过滤与沙盒 SSL 拦截**：`gsrsearch` 堆砌 4–5 个英文词加 `filetype:bitmap` 极易因严格全词匹配返回 0 结果，应精简为 2–3 个核心地标/菜名关键词（或直接用中文地标/菜名）检索；在当前环境下沙盒内访问 `commons.wikimedia.org` 会触发 `SSL: CERTIFICATE_VERIFY_FAILED`，须将检索与下载脚本单独使用 `BypassSandbox: true` 执行。
15. **Wikimedia 热门地标防道路/节庆展板/砂盘模型误匹配与 `Category:` 回退**：对梯田、溶洞或古水利工程（如龙脊梯田、芦笛岩、灵渠）直接用 `gsrsearch` 首位易命中 `road` 土路、景区入口节庆装饰或博物馆砂盘模型且偶发 TLS 握手超时；当首位候选异常或超时时，应结合 `search_web`（限定 `commons.wikimedia.org`）定位精确 `File:` 标题或改查 `generator=categorymembers`（`gcmtitle=Category:...`），再用 `titles=` 批量拉取并用 `read_file` 逐张核验主体。
16. **Wikimedia 检索“桂林”美食/夜市防香港深水埗“桂林街”穿帮**：香港深水埗有知名街道`桂林街 (Kweilin Street)`，在 Commons 用`桂林 夜市`或`Guilin street`检索时首位极易命中香港深水埗街景；应改用广西具体菜名或物产词（如`酸嘢`、`螺蛳粉`、`桂花糕`、`酿豆腐`、`五色糯米饭`）定向检索，并用 `read_file` 核验。
17. **Wikimedia `gsrsearch` 零命中时的双通道核实与冷门地标回退门禁**：对部分藏地或新近地标（如 `Drepung Monastery`、`Ramoche Temple`、`Norbulingka Lhasa`、`西藏博物馆`），Commons `gsrsearch`（尤其叠加 `filetype:bitmap`）会误返回 `0 hits`；应先结合 `search_web`（`site:commons.wikimedia.org`）与 `generator=categorymembers`（`Category:<英文名>`）核实精确 `File:` 标题，确认全网 Commons 确实缺失现代实景图（如 `南山公园`、`扎基寺`）后再回退图像生成并经 `copy_asset.py` 导入及 `sips` 压至 `<= 200 KB`。
18. **老城地标精准 Category 定位与经纬度防漂移**：对地方特色里院/山头公园/海岛（如青岛广兴里、小鱼山、小麦岛、老舍故居），直接搜英文或简中关键词易漏检；应先用 `search_web`（`site:commons.wikimedia.org`）锁定准确分类（如 `Category:Guangxingli, Qingdao`、`Category:Mai Island`）再用 `categorymembers` 选图并经 `read_file` 汰除护栏/杂乱前景；同时路线站点的 `lat/lng` 应结合附近地铁站或维基百科精确坐标交叉核验，避免市南西镇（如团岛 `120.2975`）与老城中心（`120.315`）出现跨区坐标漂移。
19. **Wikimedia Commons 括号消歧分类名、指数退避重试与现代商超门头过滤**：批量下载 `commons.wikimedia.org` 时偶发 `_ssl.c: The handshake operation timed out`，须在抓取脚本内为 `urlopen` 配置 3–4 次指数退避重试；同时部分城市街道分类使用英文括号消歧（如 `Category:Zhongshan Road (Xiamen)` 而非 `, Xiamen`），且该类商业街分类常混入现代百货/连锁店门头照（如 `Gate of Seashine Department Store`），落盘后必须逐张 `read_file` 核验并替换为真正具备夜间/历史街景质感的实景图。
20. **Wikimedia Commons 跨类溯源防误判“无实景图”**：部分地方索道、老市场或步道在 Commons 常未以标准景区名入库（如厦门钟鼓索道实拍被上传者命名为 `File:Going up Yunding mountain, Xiamen.jpg` 并归于 `Category:Bucket lifts in China`，开禾路八市实拍归于 `Xiamen-Night market.jpg`）；当直接 `gsrsearch` 返回 0 命中时，应先沿城市父分类（如 `Category:Xiamen` 下的 `Transport` / `Parks` / `Night` / `Protected Cultural Heritage Sites`）及交通设施总类（如 `Category:Bucket lifts in China`）溯源检索，并用 `read_file` 核对画面文字/地标，避免误判缺图而过早回退生图。
