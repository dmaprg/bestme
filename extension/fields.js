// Only exact, known application questions are eligible. Only the full name is composed, from the saved legal name.
// Automatic scripts may be injected again when enabling on already open tabs.
var fields = {
  firstName: ['Legal first name', '法定名', 'First name', '名', 'Given name', 'First name (legal)', 'Given name(s)'],
  lastName: ['Legal last name', '法定姓', 'Last name', '姓', 'Family name', 'Surname', 'Last name (legal)', 'Family name(s)'],
  preferredName: ['Preferred first name', '常用名', 'Preferred name', 'Preferred given name', 'First name (preferred)'],
  name: ['Full name', '姓名', 'Name'],
  email: ['Email', '电子邮箱', 'Email address', '邮箱'],
  phone: ['Phone', '电话', 'Phone number', 'Mobile phone', 'Mobile phone number', '手机号码'],
  phoneCode: ['Phone country code', '电话区号', 'Country phone code', 'Country calling code', 'Dial code', 'Phone code', 'Country dial code'],
  street: ['Street address', '街道地址', 'Street', 'Address line 1', 'Address 1', 'Street address line 1'],
  location: ['City', '城市', 'Current location', 'Location (city)', '所在城市', '现居地', 'City or town'],
  county: ['County', '县'],
  state: ['State / Province', '州 / 省', 'State', 'Province', 'State or province', 'State/Province', 'Province or territory'],
  postalCode: ['Postal code', '邮政编码', 'ZIP', 'Zip code', 'Zip / Postal code', 'Zip/Postal code', 'Postcode'],
  company: ['Current company', '当前公司', 'Current employer'],
  linkedin: ['LinkedIn URL', '领英链接', 'LinkedIn profile', 'LinkedIn profile URL', 'LinkedIn'],
  github: ['GitHub URL', 'GitHub 链接', 'GitHub profile', 'GitHub'],
  website: ['Website', '个人网站', 'Portfolio URL', 'Personal website', 'Other website'],
  school: ['School', '学校', 'School name', 'University', 'College or university', 'School or university', 'College/University', 'University name', 'Institution'],
  degree: ['Degree', '学位', 'Degree type', 'Degree level', 'Highest degree', 'Highest degree obtained', 'Highest level of education', 'Highest level of education completed', 'Education level'],
  major: ['Major / Discipline', '专业', 'Major', 'Discipline', 'Field of study', 'Area of study'],
  suffix: ['Name suffix', '姓名后缀', 'Suffix', 'Legal name suffix'],
  residency: ['U.S. residency status', '美国居留身份', 'Residency status', 'US residency status', 'Citizenship status', 'U.S. citizenship status'],
  age18: ['Are you at least 18 years old', '您是否已满18岁', 'Are you 18 years of age or older',
    'Are you 18 years old or older', 'Are you at least 18 years of age', 'Are you 18 or older', 'Are you at least 18'],
  gender: ['Gender', '性别', 'What is your gender', 'Gender identity'],
  veteran: ['Veteran status', '退伍军人身份', 'Protected veteran status', 'Are you a protected veteran', '退伍军人状态'],
  authorized: ['Are you legally authorized to work in the United States', '您是否有在美国合法工作的资格',
    'Are you authorized to work in the United States', 'Are you legally eligible to work in the United States',
    'Are you currently authorized to work in the United States', 'Are you currently legally authorized to work in the United States',
    'Are you legally authorized to work in the United States of America', 'US work authorization'],
  sponsorship: ['Will you now or in the future require sponsorship for employment visa status', '您现在或将来是否需要工作签证担保',
    'Will you now or will you in the future require employment visa sponsorship',
    'Will you now or in the future require visa sponsorship', 'Do you now or will you in the future require visa sponsorship',
    'Do you now or will you in the future require sponsorship for employment visa status',
    'Will you now or in the future require sponsorship for employment visa status (e.g., H-1B visa)',
    'Do you require visa sponsorship now or in the future', 'Will you now or in the future require sponsorship',
    'Will you require visa sponsorship now or in the future', 'Will you now or in the future require sponsorship for employment visa status (e.g., H-1B visa status)']
}

var yesNo = ['Yes', 'No']
var answerChoices = {
  degree: ['High School', "Associate's Degree", "Bachelor's Degree", "Master's Degree", 'Master of Business Administration (M.B.A.)',
    'Juris Doctor (J.D.)', 'Doctor of Medicine (M.D.)', 'Doctor of Philosophy (Ph.D.)', "Engineer's Degree", 'Other'],
  suffix: ['Jr.', 'Sr.', 'II', 'III', 'IV', 'V'],
  residency: ['U.S. Citizen', 'Permanent Resident', 'Other'],
  age18: yesNo,
  gender: ['Male', 'Female', 'Non-binary', 'I decline to answer'],
  veteran: ['I am a protected veteran', 'I am not a protected veteran', 'I decline to answer'],
  authorized: yesNo,
  sponsorship: yesNo
}
