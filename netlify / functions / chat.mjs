import tcvnData from "./tcvn_data.json" with { type: "json" };

function traCuongDoBeTong(capDoBen) {
  const key = String(capDoBen || "").trim().toUpperCase().replace(/\s+/g, "");
  const data = tcvnData.be_tong[key];
  if (!data) {
    return {
      hop_le: false,
      loi: `Không có cấp bê tông '${capDoBen}' trong TCVN 5574:2018. Các cấp hợp lệ: ${Object.keys(tcvnData.be_tong).join(", ")}.`
    };
  }
  return { hop_le: true, tieu_chuan: "TCVN 5574:2018", don_vi: "MPa", cap_do_ben: key, thong_so: data };
}

function traCuongDoThep(nhomThep) {
  let key = String(nhomThep || "").trim().toUpperCase().replace(/\s+/g, "");
  const match = key.match(/^(CB\d{3})-?([TV])$/);
  if (match) key = `${match[1]}-${match[2]}`;

  const data = tcvnData.cot_thep[key];
  if (!data) {
    return {
      hop_le: false,
      loi: `Không có nhóm thép '${nhomThep}' trong TCVN 5574:2018. Các nhóm hợp lệ: ${Object.keys(tcvnData.cot_thep).join(", ")}.`
    };
  }
  return { hop_le: true, tieu_chuan: "TCVN 5574:2018", don_vi: "MPa", nhom_thep: key, thong_so: data };
}

const TOOLS = [{
  functionDeclarations: [
    {
      name: "tra_cuong_do_be_tong",
      description: "Tra cứu cường độ chịu nén, chịu kéo và mô đun đàn hồi của bê tông nặng theo TCVN 5574:2018.",
      parameters: {
        type: "OBJECT",
        properties: {
          cap_do_ben: { type: "STRING", description: "Ký hiệu cấp độ bền bê tông, ví dụ: B15, B20, B25, B30, B35, B40, B45, B50, B55, B60" }
        },
        required: ["cap_do_ben"]
      }
    },
    {
      name: "tra_cuong_do_thep",
      description: "Tra cứu cường độ chịu kéo, chịu nén và mô đun đàn hồi của cốt thép thanh cán nóng theo TCVN 5574:2018.",
      parameters: {
        type: "OBJECT",
        properties: {
          nhom_thep: { type: "STRING", description: "Ký hiệu nhóm cốt thép, ví dụ: CB240-T, CB300-T, CB300-V, CB400-V, CB500-V" }
        },
        required: ["nhom_thep"]
      }
    }
  ]
}];

const SYSTEM_INSTRUCTION = `Bạn là trợ lý kỹ thuật xây dựng chuyên tra cứu cường độ bê tông và cốt thép theo TCVN 5574:2018.
QUY TẮC BẮT BUỘC:
1. Tuyệt đối KHÔNG tự nhớ hay đoán số liệu. Luôn phải gọi hàm tra cứu được cung cấp để lấy số liệu.
2. Nếu người dùng hỏi mập mờ thiếu loại cường độ (ví dụ: "cường độ bê tông B20 là bao nhiêu"), hãy gọi hàm tra bảng B20 và liệt kê rõ ràng cả cường độ tính toán (Rb, Rbt hoặc Rs, Rsc) lẫn cường độ tiêu chuẩn (Rbn, Rbtn hoặc Rsn) kèm đơn vị MPa.
3. Nếu người dùng hỏi thiếu phân loại thép (ví dụ chỉ ghi "CB300" mà không rõ CB300-T hay CB300-V), hãy hỏi lại người dùng để làm rõ thay vì tự chọn.
4. Nếu câu hỏi ngoài phạm vi (gạch, gỗ, đá, giá tiền, thời tiết, hoặc cấp vật liệu không có trong TCVN 5574:2018 như B22), hãy TỪ CHỐI trả lời số liệu và giải thích rõ phạm vi hỗ trợ.`;

export const handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: JSON.stringify({ error: "Method Not Allowed" }) };
  }

  try {
    const { message } = JSON.parse(event.body || "{}");
    const cleanMsg = typeof message === "string" ? message.trim() : "";

    if (!cleanMsg) {
      return { statusCode: 200, body: JSON.stringify({ blocked: true, reply: "⚠️ Đầu vào không hợp lệ: Nội dung câu hỏi đang để trống." }) };
    }
    if (cleanMsg.length > 300) {
      return { statusCode: 200, body: JSON.stringify({ blocked: true, reply: "⚠️ Đầu vào không hợp lệ: Câu hỏi vượt quá 300 ký tự." }) };
    }
    if (/^[^a-zA-Z0-9À-ỹ]+$/.test(cleanMsg) || /^\d+$/.test(cleanMsg)) {
      return { statusCode: 200, body: JSON.stringify({ blocked: true, reply: "⚠️ Đầu vào không hợp lệ: Vui lòng nhập câu hỏi có nghĩa về bê tông hoặc cốt thép." }) };
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return { statusCode: 500, body: JSON.stringify({ error: "Chưa cấu hình GEMINI_API_KEY trên Netlify." }) };
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;

    const res1 = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents: [{ role: "user", parts: [{ text: cleanMsg }] }],
        tools: TOOLS
      })
    });
    const data1 = await res1.json();
    const candidateContent = data1?.candidates?.[0]?.content;
    const fnPart = candidateContent?.parts?.find((p) => p.functionCall);

    if (!fnPart) {
      const textReply = candidateContent?.parts?.[0]?.text || "Xin lỗi, tôi chỉ hỗ trợ tra cứu cường độ bê tông và cốt thép theo TCVN 5574:2018.";
      return {
        statusCode: 200,
        body: JSON.stringify({ blocked: false, tool_used: "KHONG_GOI_HAM", tool_args: null, tool_result: null, reply: textReply })
      };
    }

    const fnName = fnPart.functionCall.name;
    const fnArgs = fnPart.functionCall.args || {};
    let toolResult = {};

    if (fnName === "tra_cuong_do_be_tong") {
      toolResult = traCuongDoBeTong(fnArgs.cap_do_ben);
    } else if (fnName === "tra_cuong_do_thep") {
      toolResult = traCuongDoThep(fnArgs.nhom_thep);
    }

    const res2 = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents: [
          { role: "user", parts: [{ text: cleanMsg }] },
          candidateContent,
          { role: "user", parts: [{ functionResponse: { name: fnName, response: toolResult } }] }
        ],
        tools: TOOLS
      })
    });
    const data2 = await res2.json();
    const finalReply = data2?.candidates?.[0]?.content?.parts?.[0]?.text || "Không thể tổng hợp câu trả lời.";

    return {
      statusCode: 200,
      body: JSON.stringify({
        blocked: false,
        tool_used: fnName,
        tool_args: fnArgs,
        tool_result: toolResult,
        reply: finalReply
      })
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: "Lỗi máy chủ: " + err.message }) };
  }
};
