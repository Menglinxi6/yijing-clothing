/** 省 → 市 → 区/县（三级联动；每级可选「不限」） */
const REGION_TREE = {
  北京市: {
    北京市: ["东城区", "西城区", "朝阳区", "丰台区", "石景山区", "海淀区", "通州区", "昌平区", "大兴区", "顺义区", "房山区", "门头沟区", "平谷区", "怀柔区", "密云区", "延庆区"],
  },
  天津市: {
    天津市: ["和平区", "河东区", "河西区", "南开区", "河北区", "红桥区", "东丽区", "西青区", "津南区", "北辰区", "武清区", "宝坻区", "滨海新区", "宁河区", "静海区", "蓟州区"],
  },
  上海市: {
    上海市: ["黄浦区", "徐汇区", "长宁区", "静安区", "普陀区", "虹口区", "杨浦区", "闵行区", "宝山区", "嘉定区", "浦东新区", "金山区", "松江区", "青浦区", "奉贤区", "崇明区"],
  },
  重庆市: {
    重庆市: ["渝中区", "江北区", "南岸区", "沙坪坝区", "九龙坡区", "大渡口区", "渝北区", "巴南区", "北碚区", "綦江区", "大足区", "璧山区", "铜梁区", "潼南区", "荣昌区", "开州区", "万州区", "涪陵区", "黔江区", "长寿区", "江津区", "合川区", "永川区", "南川区"],
  },
  河北省: {
    石家庄市: ["长安区", "桥西区", "新华区", "裕华区", "井陉矿区", "藁城区", "鹿泉区", "栾城区", "正定县", "井陉县", "行唐县", "灵寿县", "高邑县", "深泽县", "赞皇县", "无极县", "平山县", "元氏县", "赵县", "辛集市", "晋州市", "新乐市"],
    唐山市: ["路南区", "路北区", "古冶区", "开平区", "丰南区", "丰润区", "曹妃甸区", "滦州市", "滦南县", "乐亭县", "迁西县", "玉田县", "遵化市", "迁安市"],
    秦皇岛市: ["海港区", "山海关区", "北戴河区", "抚宁区", "青龙满族自治县", "昌黎县", "卢龙县"],
    邯郸市: ["邯山区", "丛台区", "复兴区", "峰峰矿区", "肥乡区", "永年区", "临漳县", "成安县", "大名县", "涉县", "磁县", "邱县", "鸡泽县", "广平县", "馆陶县", "魏县", "曲周县", "武安市"],
    邢台市: ["襄都区", "信都区", "任泽区", "南和区", "临城县", "内丘县", "柏乡县", "隆尧县", "宁晋县", "巨鹿县", "新河县", "广宗县", "平乡县", "威县", "清河县", "临西县", "南宫市", "沙河市"],
    保定市: ["竞秀区", "莲池区", "满城区", "清苑区", "徐水区", "涞水县", "阜平县", "定兴县", "唐县", "高阳县", "容城县", "涞源县", "望都县", "安新县", "易县", "曲阳县", "蠡县", "顺平县", "博野县", "雄县", "涿州市", "定州市", "安国市", "高碑店市"],
    张家口市: ["桥东区", "桥西区", "宣化区", "下花园区", "万全区", "崇礼区", "张北县", "康保县", "沽源县", "尚义县", "蔚县", "阳原县", "怀安县", "怀来县", "涿鹿县", "赤城县"],
    承德市: ["双桥区", "双滦区", "鹰手营子矿区", "承德县", "兴隆县", "滦平县", "隆化县", "丰宁满族自治县", "宽城满族自治县", "围场满族蒙古族自治县", "平泉市"],
    沧州市: ["新华区", "运河区", "沧县", "青县", "东光县", "海兴县", "盐山县", "肃宁县", "南皮县", "吴桥县", "献县", "孟村回族自治县", "泊头市", "任丘市", "黄骅市", "河间市"],
    廊坊市: ["安次区", "广阳区", "固安县", "永清县", "香河县", "大城县", "文安县", "大厂回族自治县", "霸州市", "三河市"],
    衡水市: ["桃城区", "冀州区", "枣强县", "武邑县", "武强县", "饶阳县", "安平县", "故城县", "景县", "阜城县", "深州市"],
  },
  山西省: {
    太原市: ["小店区", "迎泽区", "杏花岭区", "尖草坪区", "万柏林区", "晋源区", "清徐县", "阳曲县", "娄烦县", "古交市"],
    大同市: ["平城区", "云冈区", "新荣区", "云州区", "阳高县", "天镇县", "广灵县", "灵丘县", "浑源县", "左云县"],
    阳泉市: ["城区", "矿区", "郊区", "平定县", "盂县"],
    长治市: ["潞州区", "上党区", "屯留区", "潞城区", "襄垣县", "平顺县", "黎城县", "壶关县", "长子县", "武乡县", "沁县", "沁源县"],
    晋城市: ["城区", "沁水县", "阳城县", "陵川县", "泽州县", "高平市"],
    朔州市: ["朔城区", "平鲁区", "山阴县", "应县", "右玉县", "怀仁市"],
    晋中市: ["榆次区", "太谷区", "榆社县", "左权县", "和顺县", "昔阳县", "寿阳县", "祁县", "平遥县", "灵石县", "介休市"],
    运城市: ["盐湖区", "临猗县", "万荣县", "闻喜县", "稷山县", "新绛县", "绛县", "垣曲县", "夏县", "平陆县", "芮城县", "永济市", "河津市"],
    忻州市: ["忻府区", "定襄县", "五台县", "代县", "繁峙县", "宁武县", "静乐县", "神池县", "五寨县", "岢岚县", "河曲县", "保德县", "偏关县", "原平市"],
    临汾市: ["尧都区", "曲沃县", "翼城县", "襄汾县", "洪洞县", "古县", "安泽县", "浮山县", "吉县", "乡宁县", "大宁县", "隰县", "永和县", "蒲县", "汾西县", "侯马市", "霍州市"],
    吕梁市: ["离石区", "文水县", "交城县", "兴县", "临县", "柳林县", "石楼县", "岚县", "方山县", "中阳县", "交口县", "孝义市", "汾阳市"],
  },
  山东省: {
    济南市: ["历下区", "市中区", "槐荫区", "天桥区", "历城区", "长清区", "章丘区", "济阳区", "莱芜区", "钢城区", "平阴县", "商河县"],
    青岛市: ["市南区", "市北区", "黄岛区", "崂山区", "李沧区", "城阳区", "即墨区", "胶州市", "平度市", "莱西市"],
    淄博市: ["淄川区", "张店区", "博山区", "临淄区", "周村区", "桓台县", "高青县", "沂源县"],
    枣庄市: ["市中区", "薛城区", "峄城区", "台儿庄区", "山亭区", "滕州市"],
    东营市: ["东营区", "河口区", "垦利区", "利津县", "广饶县"],
    烟台市: ["芝罘区", "福山区", "牟平区", "莱山区", "蓬莱区", "龙口市", "莱阳市", "莱州市", "招远市", "栖霞市", "海阳市"],
    潍坊市: ["潍城区", "寒亭区", "坊子区", "奎文区", "临朐县", "昌乐县", "青州市", "诸城市", "寿光市", "安丘市", "高密市", "昌邑市"],
    济宁市: ["任城区", "兖州区", "微山县", "鱼台县", "金乡县", "嘉祥县", "汶上县", "泗水县", "梁山县", "曲阜市", "邹城市"],
    泰安市: ["泰山区", "岱岳区", "宁阳县", "东平县", "新泰市", "肥城市"],
    威海市: ["环翠区", "文登区", "荣成市", "乳山市"],
    临沂市: ["兰山区", "罗庄区", "河东区", "沂南县", "郯城县", "沂水县", "兰陵县", "费县", "平邑县", "莒南县", "蒙阴县", "临沭县"],
    德州市: ["德城区", "陵城区", "宁津县", "庆云县", "临邑县", "齐河县", "平原县", "夏津县", "武城县", "乐陵市", "禹城市"],
    聊城市: ["东昌府区", "茌平区", "阳谷县", "莘县", "东阿县", "冠县", "高唐县", "临清市"],
    滨州市: ["滨城区", "沾化区", "惠民县", "阳信县", "无棣县", "博兴县", "邹平市"],
    菏泽市: ["牡丹区", "定陶区", "曹县", "单县", "成武县", "巨野县", "郓城县", "鄄城县", "东明县"],
  },
  河南省: {
    郑州市: ["中原区", "二七区", "管城回族区", "金水区", "上街区", "惠济区", "中牟县", "巩义市", "荥阳市", "新密市", "新郑市", "登封市"],
    开封市: ["龙亭区", "顺河回族区", "鼓楼区", "禹王台区", "祥符区", "杞县", "通许县", "尉氏县", "兰考县"],
    洛阳市: ["老城区", "西工区", "瀍河回族区", "涧西区", "偃师区", "孟津区", "洛龙区", "新安县", "栾川县", "嵩县", "汝阳县", "宜阳县", "洛宁县", "伊川县"],
    平顶山市: ["新华区", "卫东区", "石龙区", "湛河区", "宝丰县", "叶县", "鲁山县", "郏县", "舞钢市", "汝州市"],
    安阳市: ["文峰区", "北关区", "殷都区", "龙安区", "安阳县", "汤阴县", "滑县", "内黄县", "林州市"],
    鹤壁市: ["鹤山区", "山城区", "淇滨区", "浚县", "淇县"],
    新乡市: ["红旗区", "卫滨区", "凤泉区", "牧野区", "新乡县", "获嘉县", "原阳县", "延津县", "封丘县", "卫辉市", "辉县市", "长垣市"],
    焦作市: ["解放区", "中站区", "马村区", "山阳区", "修武县", "博爱县", "武陟县", "温县", "沁阳市", "孟州市"],
    濮阳市: ["华龙区", "清丰县", "南乐县", "范县", "台前县", "濮阳县"],
    许昌市: ["魏都区", "建安区", "鄢陵县", "襄城县", "禹州市", "长葛市"],
    漯河市: ["源汇区", "郾城区", "召陵区", "舞阳县", "临颍县"],
    三门峡市: ["湖滨区", "陕州区", "渑池县", "卢氏县", "义马市", "灵宝市"],
    南阳市: ["宛城区", "卧龙区", "南召县", "方城县", "西峡县", "镇平县", "内乡县", "淅川县", "社旗县", "唐河县", "新野县", "桐柏县", "邓州市"],
    商丘市: ["梁园区", "睢阳区", "民权县", "睢县", "宁陵县", "柘城县", "虞城县", "夏邑县", "永城市"],
    信阳市: ["浉河区", "平桥区", "罗山县", "光山县", "新县", "商城县", "固始县", "潢川县", "淮滨县", "息县"],
    周口市: ["川汇区", "淮阳区", "扶沟县", "西华县", "商水县", "沈丘县", "郸城县", "淮阳县", "太康县", "鹿邑县", "项城市"],
    驻马店市: ["驿城区", "西平县", "上蔡县", "平舆县", "正阳县", "确山县", "泌阳县", "汝南县", "遂平县", "新蔡县"],
  },
  江苏省: {
    南京市: ["玄武区", "秦淮区", "建邺区", "鼓楼区", "浦口区", "栖霞区", "雨花台区", "江宁区", "六合区", "溧水区", "高淳区"],
    无锡市: ["锡山区", "惠山区", "滨湖区", "梁溪区", "新吴区", "江阴市", "宜兴市"],
    徐州市: ["鼓楼区", "云龙区", "贾汪区", "泉山区", "铜山区", "丰县", "沛县", "睢宁县", "新沂市", "邳州市"],
    常州市: ["天宁区", "钟楼区", "新北区", "武进区", "金坛区", "溧阳市"],
    苏州市: ["虎丘区", "吴中区", "相城区", "姑苏区", "吴江区", "常熟市", "张家港市", "昆山市", "太仓市"],
    南通市: ["崇川区", "通州区", "海门区", "如东县", "启东市", "如皋市", "海安市"],
    连云港市: ["连云区", "海州区", "赣榆区", "东海县", "灌云县", "灌南县"],
    淮安市: ["淮安区", "淮阴区", "清江浦区", "洪泽区", "涟水县", "盱眙县", "金湖县"],
    盐城市: ["亭湖区", "盐都区", "大丰区", "响水县", "滨海县", "阜宁县", "射阳县", "建湖县", "东台市"],
    扬州市: ["广陵区", "邗江区", "江都区", "宝应县", "仪征市", "高邮市"],
    镇江市: ["京口区", "润州区", "丹徒区", "丹阳市", "扬中市", "句容市"],
    泰州市: ["海陵区", "高港区", "姜堰区", "兴化市", "靖江市", "泰兴市"],
    宿迁市: ["宿城区", "宿豫区", "沭阳县", "泗阳县", "泗洪县"],
  },
  浙江省: {
    杭州市: ["上城区", "拱墅区", "西湖区", "滨江区", "萧山区", "余杭区", "临平区", "钱塘区", "富阳区", "临安区", "桐庐县", "淳安县", "建德市"],
    宁波市: ["海曙区", "江北区", "北仑区", "镇海区", "鄞州区", "奉化区", "象山县", "宁海县", "余姚市", "慈溪市"],
    温州市: ["鹿城区", "龙湾区", "瓯海区", "洞头区", "永嘉县", "平阳县", "苍南县", "文成县", "泰顺县", "瑞安市", "乐清市", "龙港市"],
    嘉兴市: ["南湖区", "秀洲区", "嘉善县", "海盐县", "海宁市", "平湖市", "桐乡市"],
    湖州市: ["吴兴区", "南浔区", "德清县", "长兴县", "安吉县"],
    绍兴市: ["越城区", "柯桥区", "上虞区", "新昌县", "诸暨市", "嵊州市"],
    金华市: ["婺城区", "金东区", "武义县", "浦江县", "磐安县", "兰溪市", "义乌市", "东阳市", "永康市"],
    衢州市: ["柯城区", "衢江区", "常山县", "开化县", "龙游县", "江山市"],
    舟山市: ["定海区", "普陀区", "岱山县", "嵊泗县"],
    台州市: ["椒江区", "黄岩区", "路桥区", "三门县", "天台县", "仙居县", "温岭市", "临海市", "玉环市"],
    丽水市: ["莲都区", "青田县", "缙云县", "遂昌县", "松阳县", "云和县", "庆元县", "景宁畲族自治县", "龙泉市"],
  },
  广东省: {
    广州市: ["荔湾区", "越秀区", "海珠区", "天河区", "白云区", "黄埔区", "番禺区", "花都区", "南沙区", "从化区", "增城区"],
    深圳市: ["罗湖区", "福田区", "南山区", "宝安区", "龙岗区", "盐田区", "龙华区", "坪山区", "光明区", "大鹏新区"],
    珠海市: ["香洲区", "斗门区", "金湾区"],
    汕头市: ["龙湖区", "金平区", "濠江区", "潮阳区", "潮南区", "澄海区", "南澳县"],
    佛山市: ["禅城区", "南海区", "顺德区", "三水区", "高明区"],
    韶关市: ["武江区", "浈江区", "曲江区", "始兴县", "仁化县", "翁源县", "乳源瑶族自治县", "新丰县", "乐昌市", "南雄市"],
    湛江市: ["赤坎区", "霞山区", "坡头区", "麻章区", "遂溪县", "徐闻县", "廉江市", "雷州市", "吴川市"],
    肇庆市: ["端州区", "鼎湖区", "高要区", "广宁县", "怀集县", "封开县", "德庆县", "四会市"],
    江门市: ["蓬江区", "江海区", "新会区", "台山市", "开平市", "鹤山市", "恩平市"],
    茂名市: ["茂南区", "电白区", "高州市", "化州市", "信宜市"],
    惠州市: ["惠城区", "惠阳区", "博罗县", "惠东县", "龙门县"],
    梅州市: ["梅江区", "梅县区", "大埔县", "丰顺县", "五华县", "平远县", "蕉岭县", "兴宁市"],
    汕尾市: ["城区", "海丰县", "陆河县", "陆丰市"],
    河源市: ["源城区", "紫金县", "龙川县", "连平县", "和平县", "东源县"],
    阳江市: ["江城区", "阳东区", "阳西县", "阳春市"],
    清远市: ["清城区", "清新区", "佛冈县", "阳山县", "连山壮族瑶族自治县", "连南瑶族自治县", "英德市", "连州市"],
    东莞市: ["东莞市"],
    中山市: ["中山市"],
    潮州市: ["湘桥区", "潮安区", "饶平县"],
    揭阳市: ["榕城区", "揭东区", "揭西县", "惠来县", "普宁市"],
    云浮市: ["云城区", "云安区", "新兴县", "郁南县", "罗定市"],
  },
  四川省: {
    成都市: ["锦江区", "青羊区", "金牛区", "武侯区", "成华区", "龙泉驿区", "青白江区", "新都区", "温江区", "双流区", "郫都区", "新津区", "金堂县", "大邑县", "蒲江县", "都江堰市", "彭州市", "邛崃市", "崇州市", "简阳市"],
    自贡市: ["自流井区", "贡井区", "大安区", "沿滩区", "荣县", "富顺县"],
    攀枝花市: ["东区", "西区", "仁和区", "米易县", "盐边县"],
    泸州市: ["江阳区", "纳溪区", "龙马潭区", "泸县", "合江县", "叙永县", "古蔺县"],
    德阳市: ["旌阳区", "罗江区", "中江县", "广汉市", "什邡市", "绵竹市"],
    绵阳市: ["涪城区", "游仙区", "安州区", "三台县", "盐亭县", "梓潼县", "北川羌族自治县", "平武县", "江油市"],
    广元市: ["利州区", "昭化区", "朝天区", "旺苍县", "青川县", "剑阁县", "苍溪县"],
    遂宁市: ["船山区", "安居区", "蓬溪县", "大英县", "射洪市"],
    内江市: ["市中区", "东兴区", "威远县", "资中县", "隆昌市"],
    乐山市: ["市中区", "沙湾区", "五通桥区", "金口河区", "犍为县", "井研县", "夹江县", "沐川县", "峨边彝族自治县", "马边彝族自治县", "峨眉山市"],
    南充市: ["顺庆区", "高坪区", "嘉陵区", "南部县", "营山县", "蓬安县", "仪陇县", "西充县", "阆中市"],
    眉山市: ["东坡区", "彭山区", "仁寿县", "洪雅县", "丹棱县", "青神县"],
    宜宾市: ["翠屏区", "南溪区", "叙州区", "江安县", "长宁县", "高县", "珙县", "筠连县", "兴文县", "屏山县"],
    广安市: ["广安区", "前锋区", "岳池县", "武胜县", "邻水县", "华蓥市"],
    达州市: ["通川区", "达川区", "宣汉县", "开江县", "大竹县", "渠县", "万源市"],
    雅安市: ["雨城区", "名山区", "荥经县", "汉源县", "石棉县", "天全县", "芦山县", "宝兴县"],
    巴中市: ["巴州区", "恩阳区", "通江县", "南江县", "平昌县"],
    资阳市: ["雁江区", "安岳县", "乐至县"],
  },
};

const UNLIMITED = "不限";

/** 后台下发的可选区域（空数组=不限制，全部开放） */
let GEO_OPTIONS = {
  enabled_provinces: [],
  enabled_cities: [],
  default_radius_km: 80,
  force_locate: 0,
};

function setGeoOptions(opts) {
  if (!opts || typeof opts !== "object") return GEO_OPTIONS;
  GEO_OPTIONS = {
    enabled_provinces: Array.isArray(opts.enabled_provinces)
      ? opts.enabled_provinces
      : [],
    enabled_cities: Array.isArray(opts.enabled_cities) ? opts.enabled_cities : [],
    default_radius_km: Number(opts.default_radius_km) || 80,
    force_locate: Number(opts.force_locate) ? 1 : 0,
  };
  return GEO_OPTIONS;
}

function getGeoOptions() {
  return GEO_OPTIONS;
}

function listProvinces() {
  const all = Object.keys(REGION_TREE);
  const enabled = GEO_OPTIONS.enabled_provinces || [];
  if (!enabled.length) return all;
  return all.filter((p) => enabled.includes(p));
}

function listCities(province) {
  if (!province || province === UNLIMITED) return [];
  const node = REGION_TREE[province];
  const cities = node ? Object.keys(node) : [];
  const enabledCities = GEO_OPTIONS.enabled_cities || [];
  if (!enabledCities.length) return cities;
  return cities.filter((c) => enabledCities.includes(c));
}

function listDistricts(province, city) {
  if (!province || !city || province === UNLIMITED || city === UNLIMITED) return [];
  const node = REGION_TREE[province];
  if (!node) return [];
  return node[city] || [];
}

/** 根据城市名反查省（帖子/定位通常只有「石家庄市」，没有「河北省」） */
function findProvinceOfCity(cityName) {
  const raw = String(cityName || "").trim();
  if (!raw) return null;
  const short = raw.replace(/市$/, "");
  for (const [prov, cities] of Object.entries(REGION_TREE)) {
    for (const city of Object.keys(cities)) {
      const cs = city.replace(/市$/, "");
      if (city === raw || cs === short) return { province: prov, city };
    }
  }
  for (const [prov, cities] of Object.entries(REGION_TREE)) {
    for (const city of Object.keys(cities)) {
      const cs = city.replace(/市$/, "");
      if (cs && (raw.includes(cs) || short.includes(cs))) {
        return { province: prov, city };
      }
    }
  }
  return null;
}

function provinceOwnsCity(province, cityName) {
  if (!province || province === UNLIMITED || !cityName) return false;
  const hit = findProvinceOfCity(cityName);
  return !!(hit && hit.province === province);
}

/**
 * 判断位置是否命中所选省市区。
 * 帖子 city 字段多为「石家庄市」，不会写「河北省」——有市时以市为准，有省无市时用省下属城市表。
 */
function matchLocationToRegion(city, address, region) {
  const c = String(city || "").trim();
  const a = String(address || "").trim();
  const blob = `${c}${a}`;
  const prov = region?.province;
  const citySel = region?.city;
  const dist = region?.district;
  const hasProv = prov && prov !== UNLIMITED;
  const hasCity = citySel && citySel !== UNLIMITED;
  const hasDist = dist && dist !== UNLIMITED;

  if (hasCity) {
    const cs = citySel.replace(/市$/, "");
    if (c !== citySel && c !== cs && !blob.includes(cs)) return false;
  } else if (hasProv) {
    const ps = prov.replace(/省|市$/, "");
    const byText = blob.includes(prov) || (ps && blob.includes(ps));
    const byCity = c && provinceOwnsCity(prov, c);
    if (!byText && !byCity) return false;
  }
  if (hasDist && !blob.includes(dist)) return false;
  return true;
}

/**
 * 绑定三级联动下拉
 * @returns {() => {province:string, city:string, district:string}} 附带 setFromCity
 */
function bindRegionCascade(ids, onChange) {
  const provEl = document.getElementById(ids.province);
  const cityEl = document.getElementById(ids.city);
  const distEl = document.getElementById(ids.district);
  if (!provEl || !cityEl || !distEl) {
    const empty = () => ({ province: UNLIMITED, city: UNLIMITED, district: UNLIMITED });
    empty.setFromCity = () => false;
    return empty;
  }

  function fill(select, items, placeholder) {
    const opts = [UNLIMITED, ...items];
    select.innerHTML = opts
      .map((v) => {
        const label =
          v === UNLIMITED ? placeholder || UNLIMITED : v;
        return `<option value="${v}">${label}</option>`;
      })
      .join("");
    select.value = UNLIMITED;
  }

  function refreshCities() {
    const p = provEl.value;
    if (!p || p === UNLIMITED) {
      fill(cityEl, [], "先选省");
      cityEl.disabled = true;
      fill(distEl, [], "先选市");
      distEl.disabled = true;
      return;
    }
    cityEl.disabled = false;
    fill(cityEl, listCities(p), "不限");
    fill(distEl, [], "先选市");
    distEl.disabled = true;
  }

  function refreshDistricts() {
    const p = provEl.value;
    const c = cityEl.value;
    if (!p || p === UNLIMITED || !c || c === UNLIMITED) {
      fill(distEl, [], "先选市");
      distEl.disabled = true;
      return;
    }
    distEl.disabled = false;
    fill(distEl, listDistricts(p, c), "不限");
  }

  function resetProvinceOptions() {
    const prev = provEl.value;
    fill(provEl, listProvinces(), "不限");
    if (prev && listProvinces().includes(prev)) provEl.value = prev;
    refreshCities();
  }

  // 初始：只能选省；市、区先灰掉
  resetProvinceOptions();
  fill(cityEl, [], "先选省");
  cityEl.disabled = true;
  fill(distEl, [], "先选市");
  distEl.disabled = true;

  provEl.addEventListener("change", () => {
    refreshCities();
    if (typeof onChange === "function") onChange(getRegionSelection());
  });
  cityEl.addEventListener("change", () => {
    refreshDistricts();
    if (typeof onChange === "function") onChange(getRegionSelection());
  });
  distEl.addEventListener("change", () => {
    if (typeof onChange === "function") onChange(getRegionSelection());
  });

  function getRegionSelection() {
    return {
      province: provEl.value || UNLIMITED,
      city: cityEl.value || UNLIMITED,
      district: distEl.value || UNLIMITED,
    };
  }

  /** 用定位城市同步下方省/市，避免「上面石家庄、下面不限」两套口径 */
  getRegionSelection.setFromCity = function setFromCity(cityName, opts = {}) {
    const hit = findProvinceOfCity(cityName);
    if (!hit) return false;
    const allowedProv = listProvinces();
    if (allowedProv.length && !allowedProv.includes(hit.province)) return false;
    const allowedCities = listCities(hit.province);
    if (allowedCities.length && !allowedCities.includes(hit.city)) return false;
    const silent = !!opts.silent;
    provEl.value = hit.province;
    refreshCities();
    cityEl.value = hit.city;
    refreshDistricts();
    if (!silent && typeof onChange === "function") onChange(getRegionSelection());
    return true;
  };

  getRegionSelection.refreshFromGeoOptions = resetProvinceOptions;

  return getRegionSelection;
}

/** 拉取后台位置白名单并应用到 REGION 下拉 */
async function fetchAndApplyGeoOptions(fetchApi) {
  try {
    const fn =
      typeof fetchApi === "function"
        ? fetchApi
        : typeof api === "function"
          ? api
          : null;
    if (!fn) return getGeoOptions();
    const data = await fn("/api/geo/options");
    setGeoOptions(data || {});
    return GEO_OPTIONS;
  } catch (_) {
    return GEO_OPTIONS;
  }
}

/** 把选中的省市区转成接口查询参数（不限的不传） */
function regionToQuery(sel) {
  const q = {};
  if (sel.province && sel.province !== UNLIMITED) q.province = sel.province;
  if (sel.city && sel.city !== UNLIMITED) q.city = sel.city;
  if (sel.district && sel.district !== UNLIMITED) q.district = sel.district;
  return q;
}
