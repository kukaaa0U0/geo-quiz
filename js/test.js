"use strict";

// Полный цикл тестирования: настройки -> раунды с таймером -> итоговый результат.

let session = null;
let timerId = null;

function startTest() {
  const map = findMap($("map-select").value);
  const total = parseInt($("question-count").value, 10);
  const k = parseInt($("candidate-count").value, 10);
  const timeLimit = parseInt($("time-limit").value, 10);
  const error = $("setup-error");

  if (!map || map.points.length < 2) {
    error.textContent = "Для теста нужна карта минимум с двумя пунктами.";
    return;
  }
  if (!Number.isInteger(total) || total < 1 || total > 50) {
    error.textContent = "Количество вопросов должно быть от 1 до 50.";
    return;
  }
  if (!Number.isInteger(k) || k < 2 || k > map.points.length) {
    error.textContent = `Число кандидатов должно быть от 2 до ${map.points.length}.`;
    return;
  }
  if (!Number.isInteger(timeLimit) || timeLimit < 0 || timeLimit > 300) {
    error.textContent = "Время должно быть от 0 до 300 секунд.";
    return;
  }

  error.textContent = "";
  session = {
    map, total, k, timeLimit,
    current: 0, answers: [], task: null,
    answered: false, finished: false, deadline: 0
  };
  $("test-map").src = mapDataUrl(map);
  showView("test");
  startRound();
}

function startRound() {
  stopTimer();
  session.task = generateTask(session.map.points, session.k);
  session.current++;
  session.answered = false;

  $("question-number").textContent = `Вопрос ${session.current} из ${session.total}`;
  $("question-title").textContent = `Где на карте находится пункт «${session.task.correct.name}»?`;
  $("answer-status").textContent = "Выберите точку на карте.";
  $("answer-status").className = "status";
  $("next-question").hidden = true;

  // Во время вопроса названия скрыты: на карте видны только номера кандидатов.
  const layer = $("test-dots");
  layer.innerHTML = "";
  session.task.candidates.forEach((candidate, index) => {
    const pixel = geoToPixel(session.map, candidate.lat, candidate.lon);
    const marker = document.createElement("div");
    marker.className = "marker";
    marker.textContent = String(index + 1);
    marker.style.left = pixel.x / session.map.width * 100 + "%";
    marker.style.top = pixel.y / session.map.height * 100 + "%";
    marker.dataset.id = candidate.id;
    layer.appendChild(marker);
  });
  startTimer();
}

function startTimer() {
  if (!session.timeLimit) {
    $("timer").textContent = "Время: без ограничения";
    return;
  }
  session.deadline = Date.now() + session.timeLimit * 1000;
  updateTimer();
  timerId = setInterval(updateTimer, 200);
}

function updateTimer() {
  const seconds = Math.max(0, Math.ceil((session.deadline - Date.now()) / 1000));
  $("timer").textContent = `Осталось: ${seconds} с`;
  if (seconds <= 0 && !session.answered) answerRound(null, null, true);
}

function stopTimer() {
  if (timerId !== null) clearInterval(timerId);
  timerId = null;
}

// Клик по карте -> пиксели клика -> ближайший к ним кандидат.
function handleTestClick(event) {
  if (!session || session.answered || session.finished) return;
  const image = $("test-map");
  const rect = image.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width * session.map.width;
  const y = (event.clientY - rect.top) / rect.height * session.map.height;

  let chosen = null;
  let bestDistance = Infinity;
  for (const candidate of session.task.candidates) {
    const pixel = geoToPixel(session.map, candidate.lat, candidate.lon);
    const distance = Math.hypot(pixel.x - x, pixel.y - y);
    if (distance < bestDistance) {
      bestDistance = distance;
      chosen = candidate;
    }
  }
  answerRound(chosen, pixelToGeo(session.map, x, y), false);
}

function answerRound(chosen, clickGeo, timedOut) {
  if (session.answered) return;
  session.answered = true;
  stopTimer();

  const correct = session.task.correct;
  const isCorrect = Boolean(chosen && chosen.id === correct.id);

  // Подсветка и названия появляются только после ответа.
  for (const marker of $("test-dots").children) {
    const candidate = session.task.candidates.find((point) => point.id === marker.dataset.id);
    const isChosen = chosen && candidate.id === chosen.id;
    const isAnswer = candidate.id === correct.id;
    if (isChosen) marker.classList.add("chosen");
    if (isAnswer) marker.classList.add("correct");
    if (isChosen || isAnswer) {
      const label = document.createElement("span");
      label.className = "marker-label";
      label.textContent = candidate.name;
      marker.appendChild(label);
    }
  }

  const status = $("answer-status");
  if (timedOut) {
    status.textContent = `Время вышло. Верный ответ: «${correct.name}».`;
    status.className = "status fail";
  } else if (isCorrect) {
    status.textContent = `Верно: это «${correct.name}».`;
    status.className = "status ok";
  } else {
    status.textContent = `Неверно. Вы выбрали «${chosen.name}», верный ответ — «${correct.name}».`;
    status.className = "status fail";
  }

  session.answers.push({
    number: session.current,
    correct: correct.name,
    chosen: chosen ? chosen.name : "Нет ответа",
    isCorrect,
    timedOut,
    missKm: clickGeo ? distanceKm(clickGeo, correct) : null
  });

  const next = $("next-question");
  next.textContent = session.current === session.total ? "Показать результат" : "Следующий вопрос";
  next.hidden = false;
}

function finishTest() {
  if (!session || session.finished) return;
  session.finished = true;
  stopTimer();

  const answered = session.answers.length;
  const correct = session.answers.filter((answer) => answer.isCorrect).length;
  const percent = answered ? Math.round(correct / answered * 100) : 0;
  $("result-summary").textContent = `${correct} верных из ${answered} пройденных вопросов (${percent}%). Всего запланировано: ${session.total}.`;

  const rows = session.answers.map((answer) => `<tr>
    <td>${answer.number}</td>
    <td>${escapeHtml(answer.correct)}</td>
    <td>${escapeHtml(answer.chosen)}</td>
    <td>${answer.isCorrect ? "Верно" : answer.timedOut ? "Время вышло" : "Неверно"}</td>
    <td>${answer.missKm === null ? "—" : answer.missKm.toFixed(1) + " км"}</td>
  </tr>`).join("");
  $("result-table").innerHTML = answered
    ? `<table><thead><tr><th>№</th><th>Загаданный пункт</th><th>Ваш выбор</th><th>Итог</th><th>Промах клика</th></tr></thead><tbody>${rows}</tbody></table>`
    : "<p>Ни одного вопроса не пройдено.</p>";
  showView("result");
}

function initTest() {
  $("start-test").addEventListener("click", startTest);
  $("test-map").addEventListener("click", handleTestClick);
  $("next-question").addEventListener("click", () => {
    if (session.current >= session.total) finishTest();
    else startRound();
  });
  $("finish-early").addEventListener("click", finishTest);
}
