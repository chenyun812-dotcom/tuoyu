/**
 * 托育在线考试成绩收集
 * 1. 在 Apps Script 新建项目，粘贴本代码
 * 2. 运行 setupExamSheet() 一次，授权后在执行日志中复制表格链接
 * 3. 部署为 Web 应用：执行身份选“我”，访问权限选“任何人”
 * 4. 将部署得到的 /exec 地址粘贴到考试管理页“成绩收集”设置中
 */
function setupExamSheet() {
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('EXAM_SHEET_ID');
  let ss;
  if (id) {
    ss = SpreadsheetApp.openById(id);
  } else {
    ss = SpreadsheetApp.create('托育服务人员在线考试成绩');
    props.setProperty('EXAM_SHEET_ID', ss.getId());
    const sh = ss.getActiveSheet();
    sh.setName('考试成绩');
    sh.appendRow(['提交时间','试卷组别','考生姓名','考生编号','得分','答对题数','未答题数','单选正确/总数','多选正确/总数','判断正确/总数','答题明细(JSON)']);
    sh.setFrozenRows(1);
  }
  Logger.log('成绩表格链接：' + ss.getUrl());
  return ss.getUrl();
}

function doPost(e) {
  try {
    const data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const id = PropertiesService.getScriptProperties().getProperty('EXAM_SHEET_ID');
    if (!id) throw new Error('请先运行 setupExamSheet() 初始化成绩表');
    const ss = SpreadsheetApp.openById(id);
    const sh = ss.getSheetByName('考试成绩') || ss.getSheets()[0];
    const b = data.byType || {};
    const fmt = x => x ? (x.correct + '/' + x.total) : '';
    sh.appendRow([
      data.time || new Date().toISOString(),
      data.exam || '',
      data.name || '',
      data.candidateId || '',
      Number(data.score || 0),
      Number(data.correct || 0),
      Number(data.unanswered || 0),
      fmt(b.single), fmt(b.multiple), fmt(b.judge),
      JSON.stringify(data.answers || [])
    ]);
    return ContentService.createTextOutput(JSON.stringify({ok:true})).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ok:false,error:String(err)})).setMimeType(ContentService.MimeType.JSON);
  }
}
