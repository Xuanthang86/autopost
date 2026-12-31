import { el } from '../utils.js';
import { pageHeader } from '../components/ui.js';

export function renderGuide({ navigate }) {
  const root = el('div');

  root.appendChild(
    pageHeader({
      title: 'Hướng dẫn sử dụng',
      subtitle: 'Tóm tắt nhanh quy trình làm việc chuẩn trên Autopost và cách dữ liệu được bảo vệ.',
      actions: [
        el('a', { href: '/huong-dan.html', target: '_blank', rel: 'noopener noreferrer', className: 'btn', text: 'Mở hướng dẫn có ảnh minh họa' }),
        el('a', { href: '/huong-dan.pdf', target: '_blank', rel: 'noopener noreferrer', className: 'btn', text: 'Tải bản PDF' }),
        el('a', { href: '/privacy.html', target: '_blank', rel: 'noopener noreferrer', className: 'btn', text: 'Chính sách quyền riêng tư' }),
      ],
    })
  );

  const steps = [
    [
      'Bước 1. Kết nối Fanpage Facebook',
      'Vào mục Kết nối tài khoản. Dán Access Token (hoặc đăng nhập Facebook nếu đã cấu hình Meta App ID). Hệ thống chỉ giữ token trong bộ nhớ phiên hiện tại để đảm bảo an toàn.',
      'connect',
      'Đi tới Kết nối tài khoản',
    ],
    [
      'Bước 2. Soạn nội dung & tách bài hàng loạt',
      'Dán nhiều bài viết bắt đầu bằng "Bài 1:", "Bài 2:" hoặc ngăn cách bằng "---". Bạn cũng có thể nhập trực tiếp từ tệp .docx hoặc .txt.',
      'composer',
      'Đi tới Soạn thảo bài viết',
    ],
    [
      'Bước 3. Ghép ảnh hàng loạt & Đăng theo danh mục hoa',
      'Đặt tên ảnh có số thứ tự đầu tiên như 1_a.jpg, 2_sp.png để ghép theo số bài. Hoặc vào mục Danh mục hoa để tải kho ảnh (ví dụ 20–50 ảnh) và file .docx/.txt chứa 60 bài: hệ thống tự tách bài, tự phân bổ 3–4 ảnh/bài không trùng nhau trong cùng 1 bài và xếp lịch giờ vàng 1 hoặc 2 bài/ngày.',
      'flowers',
      'Mở Danh mục hoa',
    ],
    [
      'Bước 4. Biên tập nâng cao bằng AI',
      'Chọn Google Gemini, OpenAI hoặc Anthropic Claude. Hỗ trợ viết bài mới, viết lại, rút gọn, mở rộng và đổi giọng văn. Bạn luôn được so sánh với bài gốc trước khi áp dụng.',
      'ai',
      'Mở Biên tập bằng AI',
    ],
    [
      'Bước 5. Xếp lịch và gửi lên Facebook',
      'Xếp lịch theo ngày liền kề (tự chọn giờ vàng), khung giờ cố định hoặc ngày rời. Sau khi kiểm tra, bấm Gửi lên Facebook. Các bài hẹn giờ hợp lệ (10 phút đến 29 ngày tới) sẽ chạy tự động trên máy chủ Meta ngay cả khi bạn đóng trình duyệt.',
      'calendar',
      'Mở Lịch đăng bài',
    ],
  ];

  root.appendChild(
    el(
      'div',
      { className: 'panel', style: 'margin-bottom:16px;' },
      steps.map(([title, desc, route, cta], i) =>
        el('div', { style: `padding:14px 0;${i < steps.length - 1 ? 'border-bottom:1px solid var(--border);' : ''}` }, [
          el('div', { className: 'row-between', style: 'align-items:flex-start;' }, [
            el('div', { style: 'max-width:68ch;' }, [
              el('h2', { text: title, style: 'font-size:15.5px;margin-bottom:4px;' }),
              el('p', { text: desc, style: 'font-size:14px;' }),
            ]),
            el('button', { type: 'button', className: 'btn btn-sm', text: cta, onClick: () => navigate(route) }),
          ]),
        ])
      )
    )
  );

  root.appendChild(
    el('div', { className: 'notice info' }, [
      el('strong', { text: 'Lưu ý về dữ liệu & lưu trữ: ' }),
      'Nội dung bài viết và lịch sử hoạt động được lưu trên trình duyệt (localStorage). Hình ảnh được lưu trong IndexedDB ngay trên thiết bị của bạn. Bạn nên vào Cài đặt → Xuất sao lưu JSON định kỳ khi muốn chuyển thiết bị.',
    ])
  );

  return root;
}
