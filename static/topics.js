/*!
 * topics.js — 自建口语话题库（Part 1 / Part 2 / Part 3）
 * 零依赖 UMD：浏览器挂 window.TopicBank，Node 下 require 供测试。
 *
 * 说明：全部按常见话题自写提纲，不抄任何题库；每条只给"说什么"的钩子，不给范文。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TopicBank = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PART1 = [
    { cat: 'Hometown', qs: ['Where is your hometown?', 'What do you like most about it?', 'Has it changed in recent years?', 'Would you move back one day?'] },
    { cat: 'Work & Study', qs: ['Do you work or are you a student?', 'What is the hardest part of it?', 'What would you like to change about it?', 'Did you choose it yourself?'] },
    { cat: 'Daily Routine', qs: ['What does a normal day look like for you?', 'Are you a morning person?', 'When do you feel most productive?', 'What would you like to change in your routine?'] },
    { cat: 'Food', qs: ['What food do you eat most often?', 'Do you cook at home?', 'Is there any food you dislike?', 'Have your eating habits changed?'] },
    { cat: 'Transport', qs: ['How do you usually get around?', 'Is public transport good where you live?', 'Do you like walking?', 'What would make commuting easier?'] },
    { cat: 'Weather', qs: ['What is the weather like today?', 'Which season do you prefer?', 'Does weather affect your mood?', 'Do you check the forecast often?'] },
    { cat: 'Technology', qs: ['How often do you use your phone?', 'Which app do you use most?', 'Do you think people rely on technology too much?', 'What device could you not live without?'] },
    { cat: 'Free Time', qs: ['What do you do to relax?', 'Do you prefer going out or staying in?', 'Have your hobbies changed since childhood?', 'Do you spend enough time on them?'] },
    { cat: 'Friends', qs: ['How often do you see your friends?', 'What makes a good friend?', 'Do you keep in touch with old classmates?', 'Is it easy to make friends where you live?'] },
    { cat: 'Learning English', qs: ['Why are you learning English?', 'Which skill is hardest for you?', 'How do you practise speaking?', 'What would help you improve fastest?'] }
  ];

  var PART2 = [
    { id: 'p2_place', title: 'Describe a place you like to spend time in', bullets: ['where it is', 'how often you go there', 'what you do there', 'and explain why you like it'] },
    { id: 'p2_person', title: 'Describe a person who influenced you', bullets: ['who the person is', 'how you met', 'what they did', 'and explain how they changed you'] },
    { id: 'p2_skill', title: 'Describe a skill you want to learn', bullets: ['what the skill is', 'why you want it', 'how you would learn it', 'and explain how it would help you'] },
    { id: 'p2_object', title: 'Describe something you bought that you use every day', bullets: ['what it is', 'when you bought it', 'how you use it', 'and explain why it matters to you'] },
    { id: 'p2_event', title: 'Describe an event you remember well', bullets: ['what happened', 'when and where it was', 'who was with you', 'and explain why you still remember it'] },
    { id: 'p2_trip', title: 'Describe a short trip you enjoyed', bullets: ['where you went', 'how you got there', 'what you did', 'and explain why it was enjoyable'] },
    { id: 'p2_habit', title: 'Describe a habit you would like to change', bullets: ['what the habit is', 'how long you have had it', 'why you want to change it', 'and explain how you would do it'] },
    { id: 'p2_book', title: 'Describe a book or film that stayed with you', bullets: ['what it was about', 'when you came across it', 'what impressed you', 'and explain why you still think about it'] },
    { id: 'p2_decision', title: 'Describe a decision you made recently', bullets: ['what you decided', 'what the options were', 'who you talked to', 'and explain why you chose it'] },
    { id: 'p2_advice', title: 'Describe a piece of advice you received', bullets: ['what the advice was', 'who gave it', 'when you got it', 'and explain whether you followed it'] },
    { id: 'p2_photo', title: 'Describe a photo you like', bullets: ['what is in the photo', 'when it was taken', 'who took it', 'and explain why you like it'] },
    { id: 'p2_work', title: 'Describe a job you find interesting', bullets: ['what the job is', 'what the person does', 'what skills it needs', 'and explain why it interests you'] },
    { id: 'p2_change', title: 'Describe a change in your life', bullets: ['what changed', 'when it happened', 'how you felt about it', 'and explain how it affects you now'] },
    { id: 'p2_public', title: 'Describe a public place that needs improving', bullets: ['what place it is', 'where it is', 'what is wrong with it', 'and explain how you would improve it'] },
    { id: 'p2_help', title: 'Describe a time you helped someone', bullets: ['who you helped', 'what the situation was', 'what you did', 'and explain how you felt afterwards'] },
    { id: 'p2_wait', title: 'Describe a time you had to wait', bullets: ['where you were', 'what you were waiting for', 'how long it took', 'and explain how you passed the time'] }
  ];

  var PART3 = [
    { cat: 'Cities', qs: ['Why do people move to big cities?', 'What can governments do to make cities more liveable?', 'Will remote work change cities?'] },
    { cat: 'Education', qs: ['Should schools teach practical skills?', 'Is online learning as effective as classroom learning?', 'How can motivation be sustained?'] },
    { cat: 'Technology', qs: ['Does technology make life simpler or more complicated?', 'Should children have phones at school?', 'What jobs will disappear first?'] },
    { cat: 'Environment', qs: ['Who should pay for environmental damage?', 'Are individual actions enough?', 'How can public transport be made more attractive?'] },
    { cat: 'Work', qs: ['Is a four-day week realistic?', 'What matters more: salary or meaning?', 'How should performance be measured?'] },
    { cat: 'Media', qs: ['How has social media changed the news?', 'Should there be limits on advertising?', 'Why do people trust some sources more than others?'] },
    { cat: 'Health', qs: ['Why do people ignore health advice?', 'Should governments tax unhealthy food?', 'How can exercise be built into daily life?'] },
    { cat: 'Culture', qs: ['Should traditional festivals be modernised?', 'What can be learned from other cultures?', 'Is globalisation making cultures more similar?'] },
    { cat: 'Money', qs: ['Why do people save differently?', 'Should young people be taught to invest?', 'Is it possible to be happy without money?'] },
    { cat: 'Time', qs: ['Why do people procrastinate?', 'Is being busy a sign of success?', 'How can people protect their free time?'] }
  ];

  function part1() { return PART1; }
  function part2() { return PART2; }
  function part3() { return PART3; }
  function cueCard(id) {
    for (var i = 0; i < PART2.length; i++) if (PART2[i].id === id) return PART2[i];
    return null;
  }
  function allQuestions() {
    var out = [];
    PART1.forEach(function (g) { g.qs.forEach(function (q) { out.push(q); }); });
    PART2.forEach(function (c) { out.push(c.title); });
    PART3.forEach(function (g) { g.qs.forEach(function (q) { out.push(q); }); });
    return out;
  }
  function stats() {
    return {
      part1Cats: PART1.length,
      part1Questions: PART1.reduce(function (a, g) { return a + g.qs.length; }, 0),
      cueCards: PART2.length,
      part3Questions: PART3.reduce(function (a, g) { return a + g.qs.length; }, 0)
    };
  }

  return { part1: part1, part2: part2, part3: part3, cueCard: cueCard, allQuestions: allQuestions, stats: stats };
});
